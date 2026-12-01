import json
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from google.genai import types
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from models import AgentActivity, Goal, ReplanningHistory, Task
from schemas import (
    AvailableDaysInput,
    AvailableDaysOutput,
    DailyStudyTimeInput,
    DailyStudyTimeOutput,
    EstimateScheduleInput,
    EstimateScheduleOutput,
    RemainingTimeInput,
    RemainingTimeOutput,
    ScheduledTaskOutput,
    TaskScheduleItemInput,
    ValidateDeadlineInput,
    ValidateDeadlineOutput,
)


# ---------------------------------------------------------------------------
# Serialization Helpers
# ---------------------------------------------------------------------------

def iso_utc(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def serialize_task(task: Task) -> dict[str, Any]:
    try:
        deps = json.loads(task.dependencies or "[]")
        if not isinstance(deps, list):
            deps = []
    except json.JSONDecodeError:
        deps = []
    return {
        "id": task.id,
        "goal_id": task.goal_id,
        "title": task.title,
        "description": task.description,
        "sequence": task.sequence,
        "estimated_hours": task.estimated_hours,
        "expected_completion_date": task.expected_completion_date,
        "dependencies": deps,
        "priority": task.priority,
        "status": task.status,
        "execution_output": task.execution_output,
        "error_message": task.error_message,
        "created_at": iso_utc(task.created_at),
        "updated_at": iso_utc(task.updated_at),
    }


def serialize_goal(goal: Goal) -> dict[str, Any]:
    return {
        "id": goal.id,
        "title": goal.title,
        "description": goal.description,
        "raw_prompt": goal.raw_prompt,
        "deadline": goal.deadline,
        "daily_study_hours": goal.daily_study_hours,
        "priority": goal.priority,
        "status": goal.status,
        "final_summary": goal.final_summary,
        "created_at": iso_utc(goal.created_at),
        "updated_at": iso_utc(goal.updated_at),
        "tasks": [serialize_task(t) for t in sorted(goal.tasks, key=lambda x: x.sequence)],
    }


def log_activity(
    db: Session,
    *,
    run_id: Optional[str],
    goal_id: Optional[str],
    step_number: int,
    step_name: str,
    user_id: Optional[str] = None,
    tool_name: Optional[str] = None,
    tool_input: Optional[Any] = None,
    tool_output: Optional[Any] = None,
    duration_ms: float = 0.0,
    status: str = "SUCCESS",
    error_message: Optional[str] = None,
) -> AgentActivity:
    """Persist an agent or tool activity entry immediately for live trace polling."""
    activity = AgentActivity(
        user_id=user_id,
        run_id=run_id,
        goal_id=goal_id,
        step_number=step_number,
        step_name=step_name,
        tool_name=tool_name,
        tool_input=json.dumps(tool_input, default=str) if tool_input is not None else None,
        tool_output=json.dumps(tool_output, default=str) if tool_output is not None else None,
        duration_ms=round(duration_ms, 2),
        status=status,
        error_message=error_message,
        created_at=datetime.now(timezone.utc),
    )
    db.add(activity)
    db.commit()
    db.refresh(activity)
    return activity


# ---------------------------------------------------------------------------
# Tool 1: Task Database Tool (SQLite-backed)
# ---------------------------------------------------------------------------

class CreateTaskToolArgs(BaseModel):
    goal_id: str
    title: str
    description: str = ""
    sequence: int = 1
    estimated_hours: float = 1.0
    expected_completion_date: str
    dependencies: list[str] = []
    priority: str = "MEDIUM"


class GetTasksToolArgs(BaseModel):
    goal_id: Optional[str] = None
    status: Optional[str] = None


class UpdateTaskStatusToolArgs(BaseModel):
    task_id: str
    status: str
    execution_output: Optional[str] = None
    error_message: Optional[str] = None


class UpdateTaskToolArgs(BaseModel):
    task_id: str
    title: Optional[str] = None
    description: Optional[str] = None
    sequence: Optional[int] = None
    estimated_hours: Optional[float] = None
    expected_completion_date: Optional[str] = None
    dependencies: Optional[list[str]] = None
    priority: Optional[str] = None


class GetTaskHistoryToolArgs(BaseModel):
    goal_id: Optional[str] = None


def create_task(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    args = CreateTaskToolArgs(**kwargs)
    goal_q = db.query(Goal).filter(Goal.id == args.goal_id)
    if user_id is not None:
        goal_q = goal_q.filter(Goal.user_id == user_id)
    goal = goal_q.first()
    if not goal:
        raise ValueError(f"Goal with id '{args.goal_id}' not found.")

    # Validate date format
    date.fromisoformat(args.expected_completion_date)
    priority = args.priority.upper()
    if priority not in {"HIGH", "MEDIUM", "LOW"}:
        priority = "MEDIUM"

    task = Task(
        user_id=goal.user_id or user_id,
        goal_id=args.goal_id,
        title=args.title.strip(),
        description=args.description.strip(),
        sequence=max(1, args.sequence),
        estimated_hours=max(0.25, float(args.estimated_hours)),
        expected_completion_date=args.expected_completion_date,
        dependencies=json.dumps(args.dependencies),
        priority=priority,
        status="PENDING",
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"created": True, "task": serialize_task(task)}


def get_tasks(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    args = GetTasksToolArgs(**kwargs)
    query = db.query(Task)
    if user_id is not None:
        query = query.filter(Task.user_id == user_id)
    if args.goal_id:
        query = query.filter(Task.goal_id == args.goal_id)
    if args.status:
        status_upper = args.status.upper()
        if status_upper not in {"PENDING", "RUNNING", "DONE", "FAILED"}:
            raise ValueError(f"Invalid task status filter: {args.status}")
        query = query.filter(Task.status == status_upper)
    tasks = query.order_by(Task.sequence.asc(), Task.created_at.asc()).all()
    return {"count": len(tasks), "tasks": [serialize_task(t) for t in tasks]}


def update_task_status(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    args = UpdateTaskStatusToolArgs(**kwargs)
    status_upper = args.status.upper()
    if status_upper not in {"PENDING", "RUNNING", "DONE", "FAILED"}:
        raise ValueError(f"Invalid status '{args.status}'. Must be PENDING, RUNNING, DONE, or FAILED.")

    q = db.query(Task).filter(Task.id == args.task_id)
    if user_id is not None:
        q = q.filter(Task.user_id == user_id)
    task = q.first()
    if not task:
        raise ValueError(f"Task with id '{args.task_id}' not found.")

    task.status = status_upper
    if args.execution_output is not None:
        task.execution_output = args.execution_output
    if args.error_message is not None:
        task.error_message = args.error_message
    elif status_upper == "DONE":
        task.error_message = None
    task.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return {"updated": True, "task": serialize_task(task)}


def update_task(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    args = UpdateTaskToolArgs(**kwargs)
    q = db.query(Task).filter(Task.id == args.task_id)
    if user_id is not None:
        q = q.filter(Task.user_id == user_id)
    task = q.first()
    if not task:
        raise ValueError(f"Task with id '{args.task_id}' not found.")

    if args.title is not None:
        task.title = args.title.strip()
    if args.description is not None:
        task.description = args.description.strip()
    if args.sequence is not None:
        task.sequence = max(1, args.sequence)
    if args.estimated_hours is not None:
        task.estimated_hours = max(0.25, float(args.estimated_hours))
    if args.expected_completion_date is not None:
        date.fromisoformat(args.expected_completion_date)
        task.expected_completion_date = args.expected_completion_date
    if args.dependencies is not None:
        task.dependencies = json.dumps(args.dependencies)
    if args.priority is not None:
        p = args.priority.upper()
        if p in {"HIGH", "MEDIUM", "LOW"}:
            task.priority = p

    task.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return {"updated": True, "task": serialize_task(task)}


def get_task_history(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    args = GetTaskHistoryToolArgs(**kwargs)
    task_q = db.query(Task)
    replan_q = db.query(ReplanningHistory)
    if user_id is not None:
        task_q = task_q.filter(Task.user_id == user_id)
        replan_q = replan_q.filter(ReplanningHistory.user_id == user_id)
    if args.goal_id:
        task_q = task_q.filter(Task.goal_id == args.goal_id)
        replan_q = replan_q.filter(ReplanningHistory.goal_id == args.goal_id)

    tasks = task_q.order_by(Task.updated_at.desc()).all()
    replans = replan_q.order_by(ReplanningHistory.created_at.desc()).all()

    return {
        "tasks_count": len(tasks),
        "completed_tasks": [serialize_task(t) for t in tasks if t.status == "DONE"],
        "failed_tasks": [serialize_task(t) for t in tasks if t.status == "FAILED"],
        "pending_tasks": [serialize_task(t) for t in tasks if t.status == "PENDING"],
        "replanning_events": [
            {
                "id": r.id,
                "goal_id": r.goal_id,
                "trigger_reason": r.trigger_reason,
                "failed_task_id": r.failed_task_id,
                "explanation": r.explanation,
                "created_at": iso_utc(r.created_at),
            }
            for r in replans
        ],
    }


# ---------------------------------------------------------------------------
# Tool 3, 4 & 5: Database Records, Progress Analyzer & Replanning Analysis
# ---------------------------------------------------------------------------

class AnalyzeProgressArgs(BaseModel):
    goal_id: Optional[str] = None


class ReplanAnalysisArgs(BaseModel):
    goal_id: str
    new_daily_hours: Optional[float] = None
    new_deadline: Optional[str] = None


def get_user_records(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    """Retrieve user-specific goals and summary counts from SQLite."""
    goal_id = kwargs.get("goal_id")
    q = db.query(Goal)
    if user_id is not None:
        q = q.filter(Goal.user_id == user_id)
    if goal_id:
        q = q.filter(Goal.id == goal_id)
    goals = q.order_by(Goal.created_at.desc()).all()
    return {
        "goals_count": len(goals),
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "deadline": g.deadline,
                "daily_study_hours": g.daily_study_hours,
                "status": g.status,
                "tasks_count": len(g.tasks),
            }
            for g in goals
        ],
    }


def analyze_progress(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    """Analyze real task completion, overdue items, and study hours from SQLite."""
    args = AnalyzeProgressArgs(**kwargs)
    q = db.query(Task)
    if user_id is not None:
        q = q.filter(Task.user_id == user_id)
    if args.goal_id:
        q = q.filter(Task.goal_id == args.goal_id)

    tasks = q.all()
    today_iso = date.today().isoformat()
    total = len(tasks)
    done = [t for t in tasks if t.status == "DONE"]
    failed = [t for t in tasks if t.status == "FAILED"]
    running = [t for t in tasks if t.status == "RUNNING"]
    pending = [t for t in tasks if t.status == "PENDING"]
    overdue = [
        t
        for t in tasks
        if t.status in {"PENDING", "RUNNING"} and t.expected_completion_date < today_iso
    ]

    completed_hours = round(sum(float(t.estimated_hours or 0) for t in done), 2)
    remaining_hours = round(
        sum(float(t.estimated_hours or 0) for t in tasks if t.status != "DONE"), 2
    )
    completion_pct = round((len(done) / total) * 100, 1) if total > 0 else 0.0

    risk_status = "ON_TRACK"
    if failed or overdue:
        risk_status = "AT_RISK" if len(failed) + len(overdue) <= 2 else "BEHIND"

    return {
        "total_tasks": total,
        "completed_tasks": len(done),
        "pending_tasks": len(pending),
        "running_tasks": len(running),
        "failed_tasks": len(failed),
        "overdue_tasks": len(overdue),
        "completion_percentage": completion_pct,
        "completed_hours": completed_hours,
        "remaining_hours": remaining_hours,
        "risk_status": risk_status,
        "overdue_titles": [t.title for t in overdue],
        "failed_titles": [t.title for t in failed],
    }


def propose_replan_analysis(db: Session, user_id: Optional[str] = None, **kwargs) -> dict[str, Any]:
    """Evaluate preserved DONE tasks vs remaining work and capacity for replanning."""
    args = ReplanAnalysisArgs(**kwargs)
    gq = db.query(Goal).filter(Goal.id == args.goal_id)
    if user_id is not None:
        gq = gq.filter(Goal.user_id == user_id)
    goal = gq.first()
    if not goal:
        raise ValueError(f"Goal '{args.goal_id}' not found.")

    target_deadline = args.new_deadline or goal.deadline
    target_daily_hours = float(args.new_daily_hours or goal.daily_study_hours)

    tasks = (
        db.query(Task)
        .filter(Task.goal_id == goal.id)
        .order_by(Task.sequence.asc())
        .all()
    )
    done_tasks = [t for t in tasks if t.status == "DONE"]
    unfinished = [t for t in tasks if t.status != "DONE"]
    rem_hours = round(sum(float(t.estimated_hours or 0) for t in unfinished), 2)

    capacity = calculate_remaining_time(
        deadline_date=target_deadline,
        remaining_hours=rem_hours,
        daily_hours=target_daily_hours,
    )

    return {
        "goal_id": goal.id,
        "goal_title": goal.title,
        "deadline": target_deadline,
        "daily_study_hours": target_daily_hours,
        "preserved_done_count": len(done_tasks),
        "unfinished_count": len(unfinished),
        "remaining_hours": rem_hours,
        "capacity_analysis": capacity,
        "preserved_titles": [t.title for t in done_tasks],
        "unfinished_titles": [t.title for t in unfinished],
    }


# ---------------------------------------------------------------------------
# Tool 2: Schedule Calculator Tool (Real Python datetime calculations)
# ---------------------------------------------------------------------------

def calculate_available_days(**kwargs) -> dict[str, Any]:
    args = AvailableDaysInput(**kwargs)
    start = date.fromisoformat(args.start_date) if args.start_date else date.today()
    deadline = date.fromisoformat(args.deadline_date)
    delta = (deadline - start).days
    # Include today + intermediate days up to deadline (if deadline == today, 1 day available)
    available = delta + 1 if delta >= 0 else 0
    out = AvailableDaysOutput(
        start_date=start.isoformat(),
        deadline_date=deadline.isoformat(),
        available_days=available,
        is_valid=delta >= 0,
    )
    return out.model_dump()


def calculate_daily_study_time(**kwargs) -> dict[str, Any]:
    args = DailyStudyTimeInput(**kwargs)
    if args.available_days <= 0:
        out = DailyStudyTimeOutput(
            total_estimated_hours=args.total_estimated_hours,
            available_days=args.available_days,
            required_daily_hours=round(args.total_estimated_hours, 2),
            note="No available days remaining before or on deadline.",
        )
        return out.model_dump()

    req = round(args.total_estimated_hours / args.available_days, 2)
    note = f"Requires approximately {req} hours/day across {args.available_days} day(s)."
    out = DailyStudyTimeOutput(
        total_estimated_hours=args.total_estimated_hours,
        available_days=args.available_days,
        required_daily_hours=req,
        note=note,
    )
    return out.model_dump()


def estimate_task_schedule(**kwargs) -> dict[str, Any]:
    # Support tasks passed either as list[dict] or JSON string
    raw_tasks = kwargs.get("tasks")
    if isinstance(raw_tasks, str):
        raw_tasks = json.loads(raw_tasks)
        kwargs["tasks"] = raw_tasks

    args = EstimateScheduleInput(**kwargs)
    start = date.fromisoformat(args.start_date)
    deadline = date.fromisoformat(args.deadline_date)

    ordered = sorted(args.tasks, key=lambda t: t.sequence)
    current_day_offset = 0
    hours_used_today = 0.0
    scheduled: list[ScheduledTaskOutput] = []
    total_hours = 0.0

    for item in ordered:
        remaining_for_task = float(item.estimated_hours)
        total_hours += remaining_for_task

        while remaining_for_task > 1e-6:
            capacity_left = args.daily_hours - hours_used_today
            if capacity_left <= 1e-6:
                current_day_offset += 1
                hours_used_today = 0.0
                capacity_left = args.daily_hours

            used = min(remaining_for_task, capacity_left)
            hours_used_today += used
            remaining_for_task -= used

        assigned_date = start + timedelta(days=current_day_offset)
        # Clamp display if needed, but accurately report whether it exceeded deadline
        scheduled.append(
            ScheduledTaskOutput(
                title=item.title,
                sequence=item.sequence,
                estimated_hours=item.estimated_hours,
                expected_completion_date=assigned_date.isoformat(),
            )
        )

    last_date = date.fromisoformat(scheduled[-1].expected_completion_date) if scheduled else start
    total_days_needed = (last_date - start).days + 1 if scheduled else 0
    within_deadline = last_date <= deadline

    out = EstimateScheduleOutput(
        scheduled_tasks=scheduled,
        total_hours=round(total_hours, 2),
        total_days_needed=total_days_needed,
        within_deadline=within_deadline,
        deadline_date=deadline.isoformat(),
    )
    return out.model_dump()


def validate_deadline(**kwargs) -> dict[str, Any]:
    args = ValidateDeadlineInput(**kwargs)
    today = date.today()
    try:
        deadline = date.fromisoformat(args.deadline_date)
    except ValueError as exc:
        raise ValueError(f"Invalid deadline date '{args.deadline_date}': {exc}")

    days_remaining = (deadline - today).days
    is_valid = days_remaining >= 0
    message = (
        f"Deadline {deadline.isoformat()} is valid ({days_remaining} day(s) from today {today.isoformat()})."
        if is_valid
        else f"Deadline {deadline.isoformat()} is in the past relative to today ({today.isoformat()})."
    )
    out = ValidateDeadlineOutput(
        deadline_date=deadline.isoformat(),
        today=today.isoformat(),
        is_valid=is_valid,
        days_remaining=days_remaining,
        message=message,
    )
    return out.model_dump()


def calculate_remaining_time(**kwargs) -> dict[str, Any]:
    args = RemainingTimeInput(**kwargs)
    today = date.today()
    deadline = date.fromisoformat(args.deadline_date)
    days_remaining = max(0, (deadline - today).days + 1)
    total_capacity = round(days_remaining * args.daily_hours, 2)
    slack = round(total_capacity - args.remaining_hours, 2)
    feasible = slack >= 0
    rec_daily = round(args.remaining_hours / days_remaining, 2) if days_remaining > 0 else args.remaining_hours

    out = RemainingTimeOutput(
        days_remaining=days_remaining,
        total_capacity_hours=total_capacity,
        remaining_hours=round(args.remaining_hours, 2),
        slack_hours=slack,
        feasible=feasible,
        recommended_daily_hours=rec_daily,
    )
    return out.model_dump()


# ---------------------------------------------------------------------------
# Gemini Function Declarations & Audited Tool Dispatcher
# ---------------------------------------------------------------------------

GEMINI_PLANNING_TOOLS = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(
            name="validate_deadline",
            description="Validate an ISO YYYY-MM-DD deadline date against today's date and compute remaining days.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "deadline_date": {"type": "STRING", "description": "Target deadline in YYYY-MM-DD format."}
                },
                "required": ["deadline_date"],
            },
        ),
        types.FunctionDeclaration(
            name="calculate_available_days",
            description="Calculate the number of inclusive study days between start_date (defaults to today) and deadline_date.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "deadline_date": {"type": "STRING", "description": "Deadline in YYYY-MM-DD format."},
                    "start_date": {"type": "STRING", "description": "Optional start date in YYYY-MM-DD format."},
                },
                "required": ["deadline_date"],
            },
        ),
        types.FunctionDeclaration(
            name="calculate_daily_study_time",
            description="Calculate required daily study hours given total estimated hours and available days.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "total_estimated_hours": {"type": "NUMBER", "description": "Total hours needed for all tasks."},
                    "available_days": {"type": "INTEGER", "description": "Number of available study days."},
                },
                "required": ["total_estimated_hours", "available_days"],
            },
        ),
        types.FunctionDeclaration(
            name="estimate_task_schedule",
            description="Assign expected_completion_date to each task in sequence based on daily_hours and start_date.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "tasks": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "title": {"type": "STRING"},
                                "estimated_hours": {"type": "NUMBER"},
                                "sequence": {"type": "INTEGER"},
                            },
                            "required": ["title", "estimated_hours", "sequence"],
                        },
                    },
                    "start_date": {"type": "STRING", "description": "Start date YYYY-MM-DD."},
                    "daily_hours": {"type": "NUMBER", "description": "Available study hours per day."},
                    "deadline_date": {"type": "STRING", "description": "Deadline date YYYY-MM-DD."},
                },
                "required": ["tasks", "start_date", "daily_hours", "deadline_date"],
            },
        ),
        types.FunctionDeclaration(
            name="calculate_remaining_time",
            description="Analyze remaining capacity, slack hours, and feasibility before the deadline.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "deadline_date": {"type": "STRING", "description": "Deadline YYYY-MM-DD."},
                    "remaining_hours": {"type": "NUMBER", "description": "Hours of remaining work."},
                    "daily_hours": {"type": "NUMBER", "description": "Study hours available per day."},
                },
                "required": ["deadline_date", "remaining_hours", "daily_hours"],
            },
        ),
        types.FunctionDeclaration(
            name="get_tasks",
            description="Retrieve existing tasks from the SQLite database, optionally filtered by goal_id or status.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING", "description": "Optional goal ID filter."},
                    "status": {"type": "STRING", "description": "Optional status: PENDING, RUNNING, DONE, or FAILED."},
                },
            },
        ),
        types.FunctionDeclaration(
            name="get_task_history",
            description="Retrieve completed tasks, failed tasks, pending tasks, and replanning history from SQLite.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING", "description": "Optional goal ID filter."},
                },
            },
        ),
        types.FunctionDeclaration(
            name="get_user_records",
            description="Retrieve user-specific goals and workload summaries from SQLite.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING", "description": "Optional goal ID filter."},
                },
            },
        ),
        types.FunctionDeclaration(
            name="analyze_progress",
            description="Analyze task completion rate, overdue tasks, remaining hours, and risk status from SQLite.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING", "description": "Optional goal ID filter."},
                },
            },
        ),
        types.FunctionDeclaration(
            name="propose_replan_analysis",
            description="Evaluate preserved completed tasks, unfinished work, and remaining study capacity before replanning.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING"},
                    "new_daily_hours": {"type": "NUMBER"},
                    "new_deadline": {"type": "STRING"},
                },
                "required": ["goal_id"],
            },
        ),
    ]
)


GEMINI_EXECUTION_TOOLS = types.Tool(
    function_declarations=[
        *GEMINI_PLANNING_TOOLS.function_declarations,
        types.FunctionDeclaration(
            name="update_task_status",
            description="Update a task's status in SQLite (PENDING, RUNNING, DONE, FAILED) and record execution output or error.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "task_id": {"type": "STRING"},
                    "status": {"type": "STRING", "description": "One of PENDING, RUNNING, DONE, FAILED."},
                    "execution_output": {"type": "STRING"},
                    "error_message": {"type": "STRING"},
                },
                "required": ["task_id", "status"],
            },
        ),
        types.FunctionDeclaration(
            name="update_task",
            description="Update task metadata (title, description, sequence, estimated_hours, expected_completion_date, priority) in SQLite.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "task_id": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "description": {"type": "STRING"},
                    "sequence": {"type": "INTEGER"},
                    "estimated_hours": {"type": "NUMBER"},
                    "expected_completion_date": {"type": "STRING"},
                    "priority": {"type": "STRING"},
                },
                "required": ["task_id"],
            },
        ),
        types.FunctionDeclaration(
            name="create_task",
            description="Create a new task for a goal in SQLite.",
            parameters={
                "type": "OBJECT",
                "properties": {
                    "goal_id": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "description": {"type": "STRING"},
                    "sequence": {"type": "INTEGER"},
                    "estimated_hours": {"type": "NUMBER"},
                    "expected_completion_date": {"type": "STRING"},
                    "dependencies": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "priority": {"type": "STRING"},
                },
                "required": ["goal_id", "title", "expected_completion_date"],
            },
        ),
    ]
)


DB_TOOLS = {
    "create_task": create_task,
    "get_tasks": get_tasks,
    "update_task_status": update_task_status,
    "update_task": update_task,
    "get_task_history": get_task_history,
    "get_user_records": get_user_records,
    "analyze_progress": analyze_progress,
    "propose_replan_analysis": propose_replan_analysis,
}

CALC_TOOLS = {
    "calculate_available_days": calculate_available_days,
    "calculate_daily_study_time": calculate_daily_study_time,
    "estimate_task_schedule": estimate_task_schedule,
    "validate_deadline": validate_deadline,
    "calculate_remaining_time": calculate_remaining_time,
}


def dispatch_tool(
    *,
    tool_name: str,
    tool_args: dict[str, Any],
    db: Session,
    run_id: Optional[str],
    goal_id: Optional[str],
    step_number: int,
    user_id: Optional[str] = None,
    step_label: Optional[str] = None,
) -> dict[str, Any]:
    """
    Execute a registered tool with Pydantic validation, measure duration,
    and persist an audited AgentActivity record in SQLite.
    """
    started = time.perf_counter()
    clean_args = tool_args or {}

    try:
        if tool_name in DB_TOOLS:
            result = DB_TOOLS[tool_name](db=db, user_id=user_id, **clean_args)
        elif tool_name in CALC_TOOLS:
            result = CALC_TOOLS[tool_name](**clean_args)
        else:
            raise ValueError(f"Unknown tool '{tool_name}' requested.")

        duration_ms = (time.perf_counter() - started) * 1000.0
        log_activity(
            db,
            user_id=user_id,
            run_id=run_id,
            goal_id=goal_id,
            step_number=step_number,
            step_name=step_label or f"Tool executed: {tool_name}",
            tool_name=tool_name,
            tool_input=clean_args,
            tool_output=result,
            duration_ms=duration_ms,
            status="SUCCESS",
        )
        return {"ok": True, "result": result}

    except (ValidationError, ValueError, Exception) as exc:
        duration_ms = (time.perf_counter() - started) * 1000.0
        err_msg = str(exc)
        log_activity(
            db,
            user_id=user_id,
            run_id=run_id,
            goal_id=goal_id,
            step_number=step_number,
            step_name=step_label or f"Tool failed: {tool_name}",
            tool_name=tool_name,
            tool_input=clean_args,
            tool_output=None,
            duration_ms=duration_ms,
            status="FAILED",
            error_message=err_msg,
        )
        return {"ok": False, "error": err_msg}

