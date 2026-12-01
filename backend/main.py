import json
import threading
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from agent import (
    AgentConfigError,
    AgentExecutionError,
    execute_goal_worker,
    plan_goal,
    register_stop_event,
    replan_goal,
    trigger_stop,
)
from config import settings
from database import get_db, init_db
from models import AgentActivity, AgentRun, Goal, ReplanningHistory, Task
from schemas import (
    ApprovePlanRequest,
    ExecuteRequest,
    ExecuteResponse,
    GoalOut,
    HistoryOut,
    PlanRequest,
    PlanResponse,
    ReplanRequest,
    ReplanResponse,
    StopRequest,
    TaskCreate,
    TaskOut,
    TaskUpdate,
)
from tools import (
    dispatch_tool,
    log_activity,
    serialize_goal,
    serialize_task,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="DeadlinePilot AI API",
    description="Autonomous Student Task & Study Planning Agent by Team NeuroNova",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _safe_json_loads(raw: Optional[str], fallback=None):
    if raw is None:
        return fallback
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


# ---------------------------------------------------------------------------
# Health Check
# ---------------------------------------------------------------------------

@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        goals_count = db.query(Goal).count()
        tasks_count = db.query(Task).count()
        db_ok = True
    except Exception as exc:
        db_ok = False
        goals_count = 0
        tasks_count = 0
        raise HTTPException(status_code=503, detail=f"Database error: {exc}")

    api_key_configured = bool(
        settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here"
    )
    return {
        "status": "ok" if db_ok else "degraded",
        "service": "DeadlinePilot AI",
        "team": "NeuroNova",
        "model": settings.gemini_model,
        "gemini_configured": api_key_configured,
        "database_connected": db_ok,
        "goals_count": goals_count,
        "tasks_count": tasks_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# AI Agent Endpoints: Plan, Approve, Execute, Replan, Stop, Activity
# ---------------------------------------------------------------------------

@app.post("/api/agent/plan", response_model=PlanResponse)
def agent_plan(req: PlanRequest, db: Session = Depends(get_db)):
    try:
        return plan_goal(db, req.goal_prompt, req.clarification_answers)
    except AgentConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except AgentExecutionError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/agent/approve", response_model=GoalOut)
def approve_plan(req: ApprovePlanRequest, db: Session = Depends(get_db)):
    """Persist a user-approved (and optionally edited) plan into SQLite."""
    try:
        date.fromisoformat(req.deadline)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid deadline date: {exc}")

    goal = Goal(
        title=req.title.strip(),
        description=req.description.strip(),
        raw_prompt=req.goal_prompt.strip() or req.title.strip(),
        deadline=req.deadline,
        daily_study_hours=req.daily_study_hours,
        priority=req.priority,
        status="APPROVED",
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)

    run = AgentRun(
        goal_id=goal.id,
        run_type="PLAN",
        status="COMPLETED",
        current_step="Plan approved and saved to SQLite",
        summary=f"Approved plan '{goal.title}' with {len(req.tasks)} tasks.",
        completed_at=datetime.now(timezone.utc),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    for idx, t in enumerate(sorted(req.tasks, key=lambda x: x.sequence), start=1):
        res = dispatch_tool(
            tool_name="create_task",
            tool_args={
                "goal_id": goal.id,
                "title": t.title,
                "description": t.description,
                "sequence": idx,
                "estimated_hours": t.estimated_hours,
                "expected_completion_date": t.expected_completion_date,
                "dependencies": t.dependencies,
                "priority": t.priority,
            },
            db=db,
            run_id=run.id,
            goal_id=goal.id,
            step_number=idx,
            step_label=f"SQLite Database saved task {idx}: {t.title}",
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Failed to save task"))

    log_activity(
        db,
        run_id=run.id,
        goal_id=goal.id,
        step_number=len(req.tasks) + 1,
        step_name="Tasks saved successfully & plan approved",
        tool_output={"goal_id": goal.id, "tasks_saved": len(req.tasks)},
        status="SUCCESS",
    )

    db.refresh(goal)
    return serialize_goal(goal)


@app.post("/api/agent/execute", response_model=ExecuteResponse)
def agent_execute(req: ExecuteRequest, db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == req.goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{req.goal_id}' not found.")

    if not settings.gemini_api_key or settings.gemini_api_key == "your_gemini_api_key_here":
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured in backend/.env. Cannot run autonomous execution.",
        )

    active_run = (
        db.query(AgentRun)
        .filter(AgentRun.goal_id == goal.id, AgentRun.run_type == "EXECUTE", AgentRun.status == "RUNNING")
        .first()
    )
    if active_run:
        return ExecuteResponse(
            run_id=active_run.id,
            goal_id=goal.id,
            status="RUNNING",
            message="Execution is already running for this goal.",
        )

    pending_count = db.query(Task).filter(Task.goal_id == goal.id, Task.status == "PENDING").count()
    if pending_count == 0:
        raise HTTPException(
            status_code=400,
            detail="No PENDING tasks to execute for this goal. Reset or replan failed/completed tasks first.",
        )

    run = AgentRun(
        goal_id=goal.id,
        run_type="EXECUTE",
        status="RUNNING",
        current_step="Starting autonomous execution engine",
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    stop_ev = register_stop_event(run.id, goal.id)
    worker = threading.Thread(
        target=execute_goal_worker,
        args=(goal.id, run.id, stop_ev),
        daemon=True,
    )
    worker.start()

    return ExecuteResponse(
        run_id=run.id,
        goal_id=goal.id,
        status="RUNNING",
        message=f"Autonomous execution started for '{goal.title}' ({pending_count} pending tasks).",
    )


@app.post("/api/agent/replan", response_model=ReplanResponse)
def agent_replan(req: ReplanRequest, db: Session = Depends(get_db)):
    try:
        return replan_goal(db, req)
    except AgentConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except AgentExecutionError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/agent/stop")
def agent_stop(req: StopRequest, db: Session = Depends(get_db)):
    stopped_keys = trigger_stop(run_id=req.run_id, goal_id=req.goal_id)

    # Also update any RUNNING AgentRun rows in DB
    q = db.query(AgentRun).filter(AgentRun.status == "RUNNING")
    if req.run_id:
        q = q.filter(AgentRun.id == req.run_id)
    if req.goal_id:
        q = q.filter(AgentRun.goal_id == req.goal_id)
    runs = q.all()
    for r in runs:
        r.status = "STOPPED"
        r.current_step = "Stop requested by user"
        r.completed_at = datetime.now(timezone.utc)
        if r.goal_id:
            g = db.query(Goal).filter(Goal.id == r.goal_id).first()
            if g and g.status == "IN_PROGRESS":
                g.status = "STOPPED"
    db.commit()

    return {
        "stopped": True,
        "stopped_targets": stopped_keys,
        "updated_runs": [r.id for r in runs],
        "message": "Stop signal delivered to active agent execution.",
    }


@app.get("/api/agent/activity")
def get_agent_activity(
    goal_id: Optional[str] = Query(default=None),
    run_id: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    act_q = db.query(AgentActivity)
    run_q = db.query(AgentRun)
    if goal_id:
        act_q = act_q.filter(AgentActivity.goal_id == goal_id)
        run_q = run_q.filter(AgentRun.goal_id == goal_id)
    if run_id:
        act_q = act_q.filter(AgentActivity.run_id == run_id)
        run_q = run_q.filter(AgentRun.id == run_id)

    activities = act_q.order_by(AgentActivity.created_at.desc(), AgentActivity.step_number.desc()).limit(limit).all()
    runs = run_q.order_by(AgentRun.started_at.desc()).limit(20).all()

    return {
        "active_runs": [
            {
                "id": r.id,
                "goal_id": r.goal_id,
                "run_type": r.run_type,
                "status": r.status,
                "current_step": r.current_step,
                "current_task_id": r.current_task_id,
                "summary": r.summary,
                "error_message": r.error_message,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            }
            for r in runs
        ],
        "activities": [
            {
                "id": a.id,
                "run_id": a.run_id,
                "goal_id": a.goal_id,
                "step_number": a.step_number,
                "step_name": a.step_name,
                "tool_name": a.tool_name,
                "tool_input": _safe_json_loads(a.tool_input),
                "tool_output": _safe_json_loads(a.tool_output),
                "duration_ms": a.duration_ms,
                "status": a.status,
                "error_message": a.error_message,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in reversed(activities)
        ],
    }


# ---------------------------------------------------------------------------
# Goals & Tasks CRUD Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/goals", response_model=list[GoalOut])
def list_goals(db: Session = Depends(get_db)):
    goals = db.query(Goal).order_by(Goal.created_at.desc()).all()
    return [serialize_goal(g) for g in goals]


@app.get("/api/goals/{goal_id}", response_model=GoalOut)
def get_goal(goal_id: str, db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{goal_id}' not found.")
    return serialize_goal(goal)


@app.delete("/api/goals/{goal_id}")
def delete_goal(goal_id: str, db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{goal_id}' not found.")
    trigger_stop(goal_id=goal_id)
    db.delete(goal)
    db.commit()
    return {"deleted": True, "goal_id": goal_id}


@app.get("/api/tasks", response_model=list[TaskOut])
def list_tasks(
    goal_id: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Task)
    if goal_id:
        q = q.filter(Task.goal_id == goal_id)
    if status:
        status_u = status.upper()
        if status_u not in {"PENDING", "RUNNING", "DONE", "FAILED"}:
            raise HTTPException(status_code=400, detail=f"Invalid status '{status}'.")
        q = q.filter(Task.status == status_u)
    tasks = q.order_by(Task.expected_completion_date.asc(), Task.sequence.asc()).all()
    return [serialize_task(t) for t in tasks]


@app.post("/api/tasks", response_model=TaskOut, status_code=201)
def create_manual_task(req: TaskCreate, db: Session = Depends(get_db)):
    goal = db.query(Goal).filter(Goal.id == req.goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{req.goal_id}' not found.")
    res = dispatch_tool(
        tool_name="create_task",
        tool_args=req.model_dump(),
        db=db,
        run_id=None,
        goal_id=req.goal_id,
        step_number=1,
        step_label=f"Manual task added: {req.title}",
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Could not create task"))
    return res["result"]["task"]


@app.patch("/api/tasks/{task_id}", response_model=TaskOut)
def patch_task(task_id: str, req: TaskUpdate, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found.")

    update_fields = req.model_dump(exclude_none=True)
    status_val = update_fields.pop("status", None)
    exec_out = update_fields.pop("execution_output", None)
    err_msg = update_fields.pop("error_message", None)

    if update_fields:
        res = dispatch_tool(
            tool_name="update_task",
            tool_args={"task_id": task_id, **update_fields},
            db=db,
            run_id=None,
            goal_id=task.goal_id,
            step_number=1,
            step_label=f"User edited task '{task.title}'",
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Failed to update task"))

    if status_val is not None or exec_out is not None or err_msg is not None:
        target_status = status_val or task.status
        res = dispatch_tool(
            tool_name="update_task_status",
            tool_args={
                "task_id": task_id,
                "status": target_status,
                "execution_output": exec_out,
                "error_message": err_msg,
            },
            db=db,
            run_id=None,
            goal_id=task.goal_id,
            step_number=1,
            step_label=f"Task '{task.title}' marked {target_status}",
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Failed to update task status"))

    db.refresh(task)
    return serialize_task(task)


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: str, db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found.")
    goal_id = task.goal_id
    title = task.title
    db.delete(task)
    db.commit()
    log_activity(
        db,
        run_id=None,
        goal_id=goal_id,
        step_number=1,
        step_name=f"Task deleted by user: {title}",
        tool_input={"task_id": task_id},
        status="INFO",
    )
    return {"deleted": True, "task_id": task_id}


# ---------------------------------------------------------------------------
# History Endpoint
# ---------------------------------------------------------------------------

@app.get("/api/history", response_model=HistoryOut)
def get_history(db: Session = Depends(get_db)):
    goals = db.query(Goal).order_by(Goal.created_at.desc()).all()
    replans = db.query(ReplanningHistory).order_by(ReplanningHistory.created_at.desc()).all()
    runs = db.query(AgentRun).order_by(AgentRun.started_at.desc()).limit(50).all()

    return {
        "goals": [serialize_goal(g) for g in goals],
        "replanning_events": [
            {
                "id": r.id,
                "goal_id": r.goal_id,
                "trigger_reason": r.trigger_reason,
                "failed_task_id": r.failed_task_id,
                "explanation": r.explanation,
                "preserved_task_ids": _safe_json_loads(r.preserved_task_ids, []),
                "adjusted_task_ids": _safe_json_loads(r.adjusted_task_ids, []),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in replans
        ],
        "runs": [
            {
                "id": run.id,
                "goal_id": run.goal_id,
                "run_type": run.run_type,
                "status": run.status,
                "current_step": run.current_step,
                "current_task_id": run.current_task_id,
                "summary": run.summary,
                "error_message": run.error_message,
                "started_at": run.started_at.isoformat() if run.started_at else None,
                "completed_at": run.completed_at.isoformat() if run.completed_at else None,
            }
            for run in runs
        ],
    }

