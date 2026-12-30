"""Phase 08 Defect Growth Trend Analysis & Statistical Change Detection ORM models."""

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
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.security import utc_now


class TrendAnalysisRun(Base):
    """Immutable persisted snapshot of a Phase 08 batch trend & change-detection run."""

    __tablename__ = "trend_analysis_runs"
    __table_args__ = (
        CheckConstraint(
            "grouping_mode IN ('TRACK_DEFECT_UID', 'SPECIMEN_CODE')",
            name="ck_trend_runs_grouping",
        ),
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_trend_runs_source_type",
        ),
        Index("ix_trend_runs_batch_div", "dataset_batch_id", "division_scope"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    analysis_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    grouping_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default="TRACK_DEFECT_UID"
    )
    noise_floor: Mapped[float] = mapped_column(Float, nullable=False, default=2.5)
    significance_alpha: Mapped[float] = mapped_column(Float, nullable=False, default=0.05)
    change_threshold: Mapped[float] = mapped_column(Float, nullable=False, default=8.0)
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    transition_matrix_json: Mapped[dict[str, Any]] = mapped_column(
        JSON, nullable=False, default=dict
    )
    cohorts_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class TrendTrackResult(Base):
    """Per-track longitudinal growth statistics and statistical change events."""

    __tablename__ = "trend_track_results"
    __table_args__ = (
        CheckConstraint(
            "trend_classification IN ("
            "'ACCELERATING_GROWTH','STEADY_GROWTH','POSSIBLE_GROWTH_NOISY',"
            "'STABLE_WITHIN_NOISE','DECREASING_OR_ARTIFACT',"
            "'VOLATILE_OR_ANOMALOUS','INSUFFICIENT_DATA')",
            name="ck_trend_tracks_class",
        ),
        Index("ix_trend_tracks_run_class", "trend_run_id", "trend_classification"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    trend_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trend_analysis_runs.id", ondelete="CASCADE"), nullable=False
    )
    track_key: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    specimen_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="SET NULL"), nullable=True
    )
    specimen_code: Mapped[str | None] = mapped_column(String(48), nullable=True)
    latest_obs_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("defect_observations.id", ondelete="SET NULL"), nullable=True
    )
    specimen_type: Mapped[str] = mapped_column(String(32), nullable=False)
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    zone_label: Mapped[str] = mapped_column(String(24), nullable=False)
    defect_family: Mapped[str] = mapped_column(String(36), nullable=False)
    usable_points: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    excluded_duplicates: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    excluded_missing: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    latest_size_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    latest_severity: Mapped[str] = mapped_column(String(24), nullable=False)
    total_size_change: Mapped[float | None] = mapped_column(Float, nullable=True)
    ols_slope_per_run: Mapped[float | None] = mapped_column(Float, nullable=True)
    ols_intercept: Mapped[float | None] = mapped_column(Float, nullable=True)
    ols_r_squared: Mapped[float | None] = mapped_column(Float, nullable=True)
    theil_sen_slope_per_run: Mapped[float | None] = mapped_column(Float, nullable=True)
    slope_per_exposure: Mapped[float | None] = mapped_column(Float, nullable=True)
    slope_per_90d: Mapped[float | None] = mapped_column(Float, nullable=True)
    residual_std: Mapped[float | None] = mapped_column(Float, nullable=True)
    mk_s_stat: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mk_z_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    mk_p_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    trend_classification: Mapped[str] = mapped_column(String(32), nullable=False)
    change_detected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    change_event_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_severity_escalated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    points_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    change_events_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, nullable=False, default=list
    )
    explanation_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    flagged_review_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("human_review_records.id", ondelete="SET NULL"), nullable=True
    )
