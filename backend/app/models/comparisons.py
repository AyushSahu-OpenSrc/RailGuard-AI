"""Phase 07 successive inspection comparison & match review ORM models."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.security import utc_now


class ComparisonRun(Base):
    """Traceable run-on-run comparison execution linking two inspection runs."""

    __tablename__ = "comparison_runs"
    __table_args__ = (
        CheckConstraint(
            "algorithm IN ('EXACT_ID', 'GREEDY_PROXIMITY', 'OPTIMAL_HUNGARIAN')",
            name="ck_comparison_runs_algo",
        ),
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_comparison_runs_source_type",
        ),
        Index("ix_comparison_runs_batch_div", "dataset_batch_id", "division_scope"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    comparison_code: Mapped[str] = mapped_column(
        String(48), unique=True, nullable=False, index=True
    )
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    baseline_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("inspection_runs.id", ondelete="CASCADE"), nullable=False
    )
    target_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("inspection_runs.id", ondelete="CASCADE"), nullable=False
    )
    algorithm: Mapped[str] = mapped_column(String(24), nullable=False)
    chainage_tolerance: Mapped[float] = mapped_column(Float, nullable=False, default=1.5)
    ambiguity_margin: Mapped[float] = mapped_column(Float, nullable=False, default=0.08)
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    evaluation_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class ComparisonMatchItem(Base):
    """Individual linkage item preserving original observation IDs and human review state."""

    __tablename__ = "comparison_match_items"
    __table_args__ = (
        CheckConstraint(
            "match_status IN ("
            "'MATCHED','NEW_OBSERVATION','MISSING_FROM_TARGET',"
            "'AMBIGUOUS_REVIEW_REQUIRED','CONFIRMED_MANUAL','REJECTED_MANUAL')",
            name="ck_comp_items_status",
        ),
        CheckConstraint(
            "review_decision IN ('PENDING', 'CONFIRMED', 'REJECTED')",
            name="ck_comp_items_review",
        ),
        Index("ix_comp_items_run_status", "comparison_run_id", "match_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    comparison_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("comparison_runs.id", ondelete="CASCADE"), nullable=False
    )
    baseline_obs_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("defect_observations.id", ondelete="SET NULL"), nullable=True
    )
    target_obs_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("defect_observations.id", ondelete="SET NULL"), nullable=True
    )
    match_status: Mapped[str] = mapped_column(String(32), nullable=False)
    match_method: Mapped[str] = mapped_column(String(24), nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    spatial_delta: Mapped[float | None] = mapped_column(Float, nullable=True)
    size_delta: Mapped[float | None] = mapped_column(Float, nullable=True)
    amplitude_delta: Mapped[float | None] = mapped_column(Float, nullable=True)
    reason_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_duplicate_involved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_missing_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    inconsistent_asset_ref: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ground_truth_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)

    review_decision: Mapped[str] = mapped_column(String(16), nullable=False, default="PENDING")
    review_rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewed_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
