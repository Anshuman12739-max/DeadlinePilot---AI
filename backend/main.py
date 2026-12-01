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
    run_study_assistant,
    trigger_stop,
    verify_gemini_connection,
)
from ai_service import ai_cache, is_any_ai_provider_configured, sanitize_error_message
from auth import AuthenticatedUser, get_current_user
from config import settings, sync_env_if_changed
from database import get_db, init_db
from models import AgentActivity, AgentRun, Goal, ReplanningHistory, Task
from schemas import (
    ApprovePlanRequest,
    CustomWeeklyScheduleRequest,
    ExecuteRequest,
    ExecuteResponse,
    GoalOut,
    HistoryOut,
    PlanRequest,
    PlanResponse,
    ReplanRequest,
    ReplanResponse,
    StopRequest,
    StudyAssistantRequest,
    StudyAssistantResponse,
    TaskCreate,
    TaskOut,
    TaskUpdate,
)
from tools import (
    analyze_progress,
    dispatch_tool,
    iso_utc,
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
    allow_origin_regex=settings.cors_origin_regex.strip() or None,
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
# Health & Auth Info
# ---------------------------------------------------------------------------

@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    sync_env_if_changed()
    try:
        goals_count = db.query(Goal).count()
        tasks_count = db.query(Task).count()
        db_ok = True
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Database error: {exc}")

    api_key_configured = bool(
        settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key_here"
    )
    fallback_configured = bool(
        (settings.fallback_ai_api_key or "").strip() and (settings.fallback_ai_model or "").strip()
    )
    supabase_configured = bool(
        settings.supabase_url and settings.supabase_publishable_key
    )
    return {
        "status": "ok" if db_ok else "degraded",
        "service": "DeadlinePilot AI",
        "team": "NeuroNova",
        "model": settings.gemini_model,
        "gemini_configured": api_key_configured,
        "fallback_provider_configured": fallback_configured,
        "fallback_provider": (settings.fallback_ai_provider or "").strip() or None if fallback_configured else None,
        "cache_entries": ai_cache.size(),
        "supabase_auth_configured": supabase_configured,
        "database_backend": "sqlite" if settings.database_url.startswith("sqlite") else "postgresql",
        "database_connected": db_ok,
        "goals_count": goals_count,
        "tasks_count": tasks_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/auth/me")
def get_me(current_user: AuthenticatedUser = Depends(get_current_user)):
    return current_user.model_dump()


# ---------------------------------------------------------------------------
# AI Agent Endpoints (Protected + User-Isolated)
# ---------------------------------------------------------------------------

@app.post("/api/agent/plan", response_model=PlanResponse)
def agent_plan(
    req: PlanRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        return plan_goal(db, req.goal_prompt, req.clarification_answers, user_id=current_user.id)
    except AgentConfigError as exc:
        raise HTTPException(status_code=503, detail=sanitize_error_message(exc))
    except AgentExecutionError as exc:
        raise HTTPException(status_code=getattr(exc, "http_status", 502), detail=sanitize_error_message(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=sanitize_error_message(exc))


@app.post("/api/agent/approve", response_model=GoalOut)
def approve_plan(
    req: ApprovePlanRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Persist a user-approved (and optionally edited) plan into SQLite scoped to current user."""
    try:
        date.fromisoformat(req.deadline)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid deadline date: {exc}")

    goal = Goal(
        user_id=current_user.id,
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
        user_id=current_user.id,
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
            user_id=current_user.id,
            step_label=f"SQLite Database saved task {idx}: {t.title}",
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Failed to save task"))

    log_activity(
        db,
        user_id=current_user.id,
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
def agent_execute(
    req: ExecuteRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    sync_env_if_changed()
    goal = (
        db.query(Goal)
        .filter(Goal.id == req.goal_id, Goal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{req.goal_id}' not found.")

    if not is_any_ai_provider_configured():
        raise HTTPException(
            status_code=503,
            detail="No AI provider is configured in backend/.env. Set GEMINI_API_KEY or fallback AI credentials.",
        )

    active_run = (
        db.query(AgentRun)
        .filter(
            AgentRun.goal_id == goal.id,
            AgentRun.user_id == current_user.id,
            AgentRun.run_type == "EXECUTE",
            AgentRun.status == "RUNNING",
        )
        .first()
    )
    if active_run:
        return ExecuteResponse(
            run_id=active_run.id,
            goal_id=goal.id,
            status="RUNNING",
            message="Execution is already running for this goal.",
        )

    pending_count = (
        db.query(Task)
        .filter(Task.goal_id == goal.id, Task.user_id == current_user.id, Task.status == "PENDING")
        .count()
    )
    if pending_count == 0:
        raise HTTPException(
            status_code=400,
            detail="No PENDING tasks to execute for this goal. Reset or replan failed/completed tasks first.",
        )

    run = AgentRun(
        user_id=current_user.id,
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
def agent_replan(
    req: ReplanRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        return replan_goal(db, req, user_id=current_user.id)
    except AgentConfigError as exc:
        raise HTTPException(status_code=503, detail=sanitize_error_message(exc))
    except AgentExecutionError as exc:
        raise HTTPException(status_code=getattr(exc, "http_status", 502), detail=sanitize_error_message(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=sanitize_error_message(exc))


@app.post("/api/agent/verify")
def verify_ai_connection(current_user: AuthenticatedUser = Depends(get_current_user)):
    """Verify real Gemini API connectivity without exposing secret keys."""
    return verify_gemini_connection()


@app.get("/api/agent/progress")
def get_progress_analysis(
    goal_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return analyze_progress(db=db, user_id=current_user.id, goal_id=goal_id)


@app.post("/api/assistant/ask", response_model=StudyAssistantResponse)
def assistant_ask(
    req: StudyAssistantRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    try:
        return run_study_assistant(db, req, user_id=current_user.id)
    except AgentConfigError as exc:
        raise HTTPException(status_code=503, detail=sanitize_error_message(exc))
    except AgentExecutionError as exc:
        raise HTTPException(status_code=getattr(exc, "http_status", 502), detail=sanitize_error_message(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Study Assistant failed cleanly: {sanitize_error_message(exc)}")


@app.post("/api/schedule/calculate")
def calculate_custom_weekly_schedule(
    req: CustomWeeklyScheduleRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """Distribute user's pending tasks across custom per-day availability hours."""
    q = db.query(Task).filter(Task.user_id == current_user.id, Task.status.in_(["PENDING", "RUNNING", "FAILED"]))
    if req.goal_id:
        q = q.filter(Task.goal_id == req.goal_id)
    pending = q.order_by(Task.expected_completion_date.asc(), Task.sequence.asc()).all()

    task_pool = [
        {
            "id": t.id,
            "title": t.title,
            "remaining_hours": float(t.estimated_hours or 1.0),
            "priority": t.priority,
            "status": t.status,
        }
        for t in pending
    ]

    schedule_days = []
    idx = 0
    for slot in req.availability:
        cap = float(slot.hours)
        used = 0.0
        assigned = []
        while idx < len(task_pool) and cap - used > 1e-6:
            curr = task_pool[idx]
            alloc = min(curr["remaining_hours"], cap - used)
            assigned.append(
                {
                    "task_id": curr["id"],
                    "title": curr["title"],
                    "allocated_hours": round(alloc, 2),
                    "priority": curr["priority"],
                    "status": curr["status"],
                }
            )
            used = round(used + alloc, 2)
            curr["remaining_hours"] = round(curr["remaining_hours"] - alloc, 2)
            if curr["remaining_hours"] <= 1e-6:
                idx += 1

        schedule_days.append(
            {
                "day": slot.day,
                "available_hours": cap,
                "allocated_hours": used,
                "tasks": assigned,
            }
        )

    total_available = round(sum(s.hours for s in req.availability), 2)
    total_allocated = round(sum(d["allocated_hours"] for d in schedule_days), 2)
    return {
        "days": schedule_days,
        "total_available_hours": total_available,
        "total_allocated_hours": total_allocated,
        "unassigned_tasks": [t for t in task_pool[idx:] if t["remaining_hours"] > 0],
    }


@app.post("/api/agent/stop")
def agent_stop(
    req: StopRequest,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    q = db.query(AgentRun).filter(
        AgentRun.status == "RUNNING",
        AgentRun.user_id == current_user.id,
    )
    if req.run_id:
        q = q.filter(AgentRun.id == req.run_id)
    if req.goal_id:
        q = q.filter(AgentRun.goal_id == req.goal_id)
    runs = q.all()

    stopped_keys: list[str] = []
    for r in runs:
        stopped_keys.extend(trigger_stop(run_id=r.id, goal_id=r.goal_id))
        r.status = "STOPPED"
        r.current_step = "Stop requested by user"
        r.completed_at = datetime.now(timezone.utc)
        if r.goal_id:
            g = (
                db.query(Goal)
                .filter(Goal.id == r.goal_id, Goal.user_id == current_user.id)
                .first()
            )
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
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    act_q = db.query(AgentActivity).filter(AgentActivity.user_id == current_user.id)
    run_q = db.query(AgentRun).filter(AgentRun.user_id == current_user.id)
    if goal_id:
        act_q = act_q.filter(AgentActivity.goal_id == goal_id)
        run_q = run_q.filter(AgentRun.goal_id == goal_id)
    if run_id:
        act_q = act_q.filter(AgentActivity.run_id == run_id)
        run_q = run_q.filter(AgentRun.id == run_id)

    activities = (
        act_q.order_by(AgentActivity.created_at.desc(), AgentActivity.step_number.desc())
        .limit(limit)
        .all()
    )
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
                "started_at": iso_utc(r.started_at),
                "completed_at": iso_utc(r.completed_at),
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
                "created_at": iso_utc(a.created_at),
            }
            for a in reversed(activities)
        ],
    }


# ---------------------------------------------------------------------------
# Goals & Tasks CRUD Endpoints (User-Isolated)
# ---------------------------------------------------------------------------

@app.get("/api/goals", response_model=list[GoalOut])
def list_goals(
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    goals = (
        db.query(Goal)
        .filter(Goal.user_id == current_user.id)
        .order_by(Goal.created_at.desc())
        .all()
    )
    return [serialize_goal(g) for g in goals]


@app.get("/api/goals/{goal_id}", response_model=GoalOut)
def get_goal(
    goal_id: str,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    goal = (
        db.query(Goal)
        .filter(Goal.id == goal_id, Goal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{goal_id}' not found.")
    return serialize_goal(goal)


@app.delete("/api/goals/{goal_id}")
def delete_goal(
    goal_id: str,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    goal = (
        db.query(Goal)
        .filter(Goal.id == goal_id, Goal.user_id == current_user.id)
        .first()
    )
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
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    q = db.query(Task).filter(Task.user_id == current_user.id)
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
def create_manual_task(
    req: TaskCreate,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    goal = (
        db.query(Goal)
        .filter(Goal.id == req.goal_id, Goal.user_id == current_user.id)
        .first()
    )
    if not goal:
        raise HTTPException(status_code=404, detail=f"Goal '{req.goal_id}' not found.")
    res = dispatch_tool(
        tool_name="create_task",
        tool_args=req.model_dump(),
        db=db,
        run_id=None,
        goal_id=req.goal_id,
        step_number=1,
        user_id=current_user.id,
        step_label=f"Manual task added: {req.title}",
    )
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Could not create task"))
    return res["result"]["task"]


@app.patch("/api/tasks/{task_id}", response_model=TaskOut)
def patch_task(
    task_id: str,
    req: TaskUpdate,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )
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
            user_id=current_user.id,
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
            user_id=current_user.id,
            step_label=f"Task '{task.title}' marked {target_status}",
        )
        if not res.get("ok"):
            raise HTTPException(status_code=400, detail=res.get("error", "Failed to update task status"))

    db.refresh(task)
    return serialize_task(task)


@app.delete("/api/tasks/{task_id}")
def delete_task(
    task_id: str,
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found.")
    goal_id = task.goal_id
    title = task.title
    db.delete(task)
    db.commit()
    log_activity(
        db,
        user_id=current_user.id,
        run_id=None,
        goal_id=goal_id,
        step_number=1,
        step_name=f"Task deleted by user: {title}",
        tool_input={"task_id": task_id},
        status="INFO",
    )
    return {"deleted": True, "task_id": task_id}


# ---------------------------------------------------------------------------
# History Endpoint (User-Isolated)
# ---------------------------------------------------------------------------

@app.get("/api/history", response_model=HistoryOut)
def get_history(
    db: Session = Depends(get_db),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    goals = (
        db.query(Goal)
        .filter(Goal.user_id == current_user.id)
        .order_by(Goal.created_at.desc())
        .all()
    )
    replans = (
        db.query(ReplanningHistory)
        .filter(ReplanningHistory.user_id == current_user.id)
        .order_by(ReplanningHistory.created_at.desc())
        .all()
    )
    runs = (
        db.query(AgentRun)
        .filter(AgentRun.user_id == current_user.id)
        .order_by(AgentRun.started_at.desc())
        .limit(50)
        .all()
    )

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
                "created_at": iso_utc(r.created_at),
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
                "started_at": iso_utc(run.started_at),
                "completed_at": iso_utc(run.completed_at),
            }
            for run in runs
        ],
    }
