from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


TaskStatus = Literal["PENDING", "RUNNING", "DONE", "FAILED"]
TaskPriority = Literal["HIGH", "MEDIUM", "LOW"]


# ---------------------------------------------------------------------------
# Draft / Planned Tasks & Plan Request/Response
# ---------------------------------------------------------------------------

class PlanRequest(BaseModel):
    goal_prompt: str = Field(..., min_length=3, max_length=4000, description="Natural-language student goal")
    clarification_answers: Optional[dict[str, str]] = Field(
        default=None,
        description="Optional answers to previous clarifying questions",
    )

    @field_validator("goal_prompt")
    @classmethod
    def check_not_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Please describe your study goal (at least 3 characters).")
        return cleaned


class PlannedTaskItem(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(default="")
    sequence: int = Field(..., ge=1)
    estimated_hours: float = Field(..., gt=0, le=24)
    expected_completion_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    dependencies: list[str] = Field(default_factory=list)
    priority: TaskPriority = "MEDIUM"
    status: TaskStatus = "PENDING"

    @field_validator("dependencies", mode="before")
    @classmethod
    def coerce_dependencies_to_strings(cls, v: Any) -> list[str]:
        if v is None:
            return []
        if isinstance(v, list):
            return [str(item).strip() for item in v if item is not None and str(item).strip()]
        return [str(v).strip()] if str(v).strip() else []


class DraftPlan(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(default="")
    deadline: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    daily_study_hours: float = Field(..., gt=0, le=18)
    priority: TaskPriority = "HIGH"
    total_estimated_hours: float = Field(..., ge=0)
    feasible: bool = True
    feasibility_note: str = ""
    tasks: list[PlannedTaskItem] = Field(default_factory=list)


class PlanResponse(BaseModel):
    status: Literal["CLARIFICATION_NEEDED", "PLAN_READY"]
    run_id: str
    needs_clarification: bool = False
    clarifying_questions: list[str] = Field(default_factory=list)
    detected_info: dict[str, Any] = Field(default_factory=dict)
    missing_info: list[str] = Field(default_factory=list)
    plan: Optional[DraftPlan] = None
    agent_reasoning: str = ""


class ApprovePlanRequest(BaseModel):
    goal_prompt: str = Field(default="")
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(default="")
    deadline: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    daily_study_hours: float = Field(..., gt=0, le=18)
    priority: TaskPriority = "HIGH"
    tasks: list[PlannedTaskItem] = Field(..., min_length=1)


# ---------------------------------------------------------------------------
# Database Task & Goal Schemas
# ---------------------------------------------------------------------------

class TaskCreate(BaseModel):
    goal_id: str
    title: str = Field(..., min_length=1, max_length=255)
    description: str = Field(default="")
    sequence: int = Field(default=1, ge=1)
    estimated_hours: float = Field(default=1.0, gt=0, le=24)
    expected_completion_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    dependencies: list[str] = Field(default_factory=list)
    priority: TaskPriority = "MEDIUM"


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    sequence: Optional[int] = Field(default=None, ge=1)
    estimated_hours: Optional[float] = Field(default=None, gt=0, le=24)
    expected_completion_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    dependencies: Optional[list[str]] = None
    priority: Optional[TaskPriority] = None
    status: Optional[TaskStatus] = None
    execution_output: Optional[str] = None
    error_message: Optional[str] = None


class TaskOut(BaseModel):
    id: str
    goal_id: str
    title: str
    description: str
    sequence: int
    estimated_hours: float
    expected_completion_date: str
    dependencies: list[str]
    priority: str
    status: str
    execution_output: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class GoalOut(BaseModel):
    id: str
    title: str
    description: str
    raw_prompt: str
    deadline: str
    daily_study_hours: float
    priority: str
    status: str
    final_summary: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    tasks: list[TaskOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Execution, Replanning, Stop & Activity Schemas
# ---------------------------------------------------------------------------

class ExecuteRequest(BaseModel):
    goal_id: str


class ExecuteResponse(BaseModel):
    run_id: str
    goal_id: str
    status: str
    message: str


class ReplanRequest(BaseModel):
    goal_id: str
    reason: str = Field(..., min_length=3, max_length=2000)
    failed_task_id: Optional[str] = None
    new_deadline: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    new_daily_study_hours: Optional[float] = Field(default=None, gt=0, le=18)
    preview: bool = Field(default=False, description="If true, propose changes without writing to SQLite until approved")

    @field_validator("reason")
    @classmethod
    def check_reason(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Please provide a reason for replanning.")
        return cleaned


class ReplanResponse(BaseModel):
    run_id: str
    goal_id: str
    applied: bool = True
    explanation: str
    preserved_tasks_count: int
    adjusted_tasks_count: int
    proposed_tasks: list[PlannedTaskItem] = Field(default_factory=list)
    goal: Optional[GoalOut] = None


# ---------------------------------------------------------------------------
# AI Study Assistant & Custom Weekly Schedule Schemas
# ---------------------------------------------------------------------------

AssistantMode = Literal["explain", "notes", "questions", "revision", "summarize"]


class StudyAssistantRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=4000)
    mode: AssistantMode = "explain"
    subject: Optional[str] = Field(default=None, max_length=120)
    difficulty: Optional[str] = Field(default="Intermediate", max_length=40)
    study_material: Optional[str] = Field(default=None, max_length=8000)

    @field_validator("prompt")
    @classmethod
    def check_prompt(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Please enter a study question or topic.")
        return cleaned


class PracticeQuestion(BaseModel):
    question: str
    hint: str = ""
    answer: str = ""


class StudyAssistantResponse(BaseModel):
    mode: AssistantMode
    title: str
    explanation: str
    code_example: Optional[str] = None
    code_output_explanation: Optional[str] = None
    key_notes: list[str] = Field(default_factory=list)
    practice_questions: list[PracticeQuestion] = Field(default_factory=list)
    model_used: str = ""


class DayAvailability(BaseModel):
    day: str
    hours: float = Field(..., ge=0, le=18)


class CustomWeeklyScheduleRequest(BaseModel):
    goal_id: Optional[str] = None
    availability: list[DayAvailability] = Field(..., min_length=1)


class StopRequest(BaseModel):
    goal_id: Optional[str] = None
    run_id: Optional[str] = None


class ActivityOut(BaseModel):
    id: str
    run_id: Optional[str] = None
    goal_id: Optional[str] = None
    step_number: int
    step_name: str
    tool_name: Optional[str] = None
    tool_input: Optional[Any] = None
    tool_output: Optional[Any] = None
    duration_ms: float
    status: str
    error_message: Optional[str] = None
    created_at: datetime


class ReplanningEventOut(BaseModel):
    id: str
    goal_id: str
    trigger_reason: str
    failed_task_id: Optional[str] = None
    explanation: str
    preserved_task_ids: list[str]
    adjusted_task_ids: list[str]
    created_at: datetime


class AgentRunOut(BaseModel):
    id: str
    goal_id: Optional[str] = None
    run_type: str
    status: str
    current_step: str
    current_task_id: Optional[str] = None
    summary: Optional[str] = None
    error_message: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None


class HistoryOut(BaseModel):
    goals: list[GoalOut]
    replanning_events: list[ReplanningEventOut]
    runs: list[AgentRunOut]


# ---------------------------------------------------------------------------
# Tool Validation Schemas (used by tools.py for Pydantic arg/output checks)
# ---------------------------------------------------------------------------

class AvailableDaysInput(BaseModel):
    deadline_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    start_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class AvailableDaysOutput(BaseModel):
    start_date: str
    deadline_date: str
    available_days: int
    is_valid: bool


class DailyStudyTimeInput(BaseModel):
    total_estimated_hours: float = Field(..., ge=0)
    available_days: int = Field(..., ge=0)


class DailyStudyTimeOutput(BaseModel):
    total_estimated_hours: float
    available_days: int
    required_daily_hours: float
    note: str


class TaskScheduleItemInput(BaseModel):
    title: str
    estimated_hours: float = Field(..., gt=0, le=24)
    sequence: int = Field(..., ge=1)


class EstimateScheduleInput(BaseModel):
    tasks: list[TaskScheduleItemInput]
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    daily_hours: float = Field(..., gt=0, le=18)
    deadline_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


class ScheduledTaskOutput(BaseModel):
    title: str
    sequence: int
    estimated_hours: float
    expected_completion_date: str


class EstimateScheduleOutput(BaseModel):
    scheduled_tasks: list[ScheduledTaskOutput]
    total_hours: float
    total_days_needed: int
    within_deadline: bool
    deadline_date: str


class ValidateDeadlineInput(BaseModel):
    deadline_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


class ValidateDeadlineOutput(BaseModel):
    deadline_date: str
    today: str
    is_valid: bool
    days_remaining: int
    message: str


class RemainingTimeInput(BaseModel):
    deadline_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    remaining_hours: float = Field(..., ge=0)
    daily_hours: float = Field(..., gt=0, le=18)


class RemainingTimeOutput(BaseModel):
    days_remaining: int
    total_capacity_hours: float
    remaining_hours: float
    slack_hours: float
    feasible: bool
    recommended_daily_hours: float

