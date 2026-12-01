import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Goal(Base):
    __tablename__ = "goals"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(64), nullable=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False, default="")
    raw_prompt = Column(Text, nullable=False, default="")
    deadline = Column(String(20), nullable=False)  # ISO YYYY-MM-DD
    daily_study_hours = Column(Float, nullable=False, default=2.0)
    priority = Column(String(20), nullable=False, default="HIGH")
    status = Column(String(30), nullable=False, default="APPROVED")  # APPROVED, IN_PROGRESS, COMPLETED, FAILED, STOPPED
    final_summary = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    tasks = relationship(
        "Task",
        back_populates="goal",
        cascade="all, delete-orphan",
        order_by="Task.sequence",
    )
    runs = relationship(
        "AgentRun",
        back_populates="goal",
        cascade="all, delete-orphan",
    )
    activities = relationship(
        "AgentActivity",
        back_populates="goal",
        cascade="all, delete-orphan",
    )
    replanning_events = relationship(
        "ReplanningHistory",
        back_populates="goal",
        cascade="all, delete-orphan",
    )


class Task(Base):
    __tablename__ = "tasks"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(64), nullable=True, index=True)
    goal_id = Column(String(36), ForeignKey("goals.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False, default="")
    sequence = Column(Integer, nullable=False, default=1)
    estimated_hours = Column(Float, nullable=False, default=1.0)
    expected_completion_date = Column(String(20), nullable=False)  # ISO YYYY-MM-DD
    dependencies = Column(Text, nullable=False, default="[]")  # JSON array of task titles or IDs
    priority = Column(String(20), nullable=False, default="MEDIUM")  # HIGH, MEDIUM, LOW
    status = Column(String(20), nullable=False, default="PENDING")  # PENDING, RUNNING, DONE, FAILED
    execution_output = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    goal = relationship("Goal", back_populates="tasks")


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(64), nullable=True, index=True)
    goal_id = Column(String(36), ForeignKey("goals.id", ondelete="CASCADE"), nullable=True, index=True)
    run_type = Column(String(20), nullable=False)  # PLAN, EXECUTE, REPLAN
    status = Column(String(20), nullable=False, default="RUNNING")  # RUNNING, COMPLETED, FAILED, STOPPED
    current_step = Column(String(255), nullable=False, default="Initializing")
    current_task_id = Column(String(36), nullable=True)
    summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    goal = relationship("Goal", back_populates="runs")
    activities = relationship("AgentActivity", back_populates="run", cascade="all, delete-orphan")


class AgentActivity(Base):
    __tablename__ = "agent_activity"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(64), nullable=True, index=True)
    run_id = Column(String(36), ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=True, index=True)
    goal_id = Column(String(36), ForeignKey("goals.id", ondelete="CASCADE"), nullable=True, index=True)
    step_number = Column(Integer, nullable=False, default=1)
    step_name = Column(String(255), nullable=False)
    tool_name = Column(String(100), nullable=True)
    tool_input = Column(Text, nullable=True)
    tool_output = Column(Text, nullable=True)
    duration_ms = Column(Float, nullable=False, default=0.0)
    status = Column(String(20), nullable=False, default="SUCCESS")  # SUCCESS, FAILED, INFO
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    run = relationship("AgentRun", back_populates="activities")
    goal = relationship("Goal", back_populates="activities")


class ReplanningHistory(Base):
    __tablename__ = "replanning_history"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(64), nullable=True, index=True)
    goal_id = Column(String(36), ForeignKey("goals.id", ondelete="CASCADE"), nullable=False, index=True)
    trigger_reason = Column(Text, nullable=False)
    failed_task_id = Column(String(36), nullable=True)
    explanation = Column(Text, nullable=False)
    preserved_task_ids = Column(Text, nullable=False, default="[]")
    adjusted_task_ids = Column(Text, nullable=False, default="[]")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    goal = relationship("Goal", back_populates="replanning_events")

