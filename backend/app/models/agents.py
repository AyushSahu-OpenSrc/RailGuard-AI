"""Phase 12 Bounded Agentic AI Orchestration ORM models."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.security import utc_now


class AgentWorkflowRun(Base):
    """Persisted multi-agent research advisory workflow requiring human approval."""

    __tablename__ = "agent_workflow_runs"
    __table_args__ = (
        CheckConstraint(
            "approval_status IN ('AWAITING_HUMAN_APPROVAL', 'APPROVED_ADVISORY', 'REJECTED')",
            name="ck_agent_runs_approval",
        ),
        CheckConstraint(
            "provider_mode IN ('deterministic_local', 'external_optional')",
            name="ck_agent_runs_provider",
        ),
        Index("ix_agent_runs_batch_status", "dataset_batch_id", "approval_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    workflow_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    provider_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default="deterministic_local"
    )
    objective: Mapped[str] = mapped_column(String(240), nullable=False)
    approval_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="AWAITING_HUMAN_APPROVAL"
    )
    summary_markdown: Mapped[str] = mapped_column(Text, nullable=False, default="")
    citations_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    review_rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class AgentStepLog(Base):
    """Immutable step log for each of the 7 bounded research-support agents."""

    __tablename__ = "agent_step_logs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('COMPLETED', 'WARNING', 'SKIPPED', 'ERROR')",
            name="ck_agent_steps_status",
        ),
        Index("ix_agent_steps_workflow_order", "workflow_run_id", "step_order"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    workflow_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("agent_workflow_runs.id", ondelete="CASCADE"), nullable=False
    )
    step_order: Mapped[int] = mapped_column(Integer, nullable=False)
    agent_name: Mapped[str] = mapped_column(String(64), nullable=False)
    tool_scope: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="COMPLETED")
    output_summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    output_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    executed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
