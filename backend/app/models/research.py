"""Phase 04 research ORM models (PostgreSQL / Neon & SQLite compatible).

All synthetic records carry explicit `data_source_type='synthetic'` provenance and
dimensionless demo indices (never representing actual railway measurements or
statutory railway safety thresholds).
"""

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

SYNTHETIC_DISCLAIMER = (
    "SYNTHETIC RESEARCH DATA ONLY: Dimensionless illustrative values; "
    "not actual railway measurements and not validated for field safety decisions."
)


class DatasetBatch(Base):
    """Dataset provenance header recording generation seed, schema version, and QA summary."""

    __tablename__ = "dataset_batches"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_dataset_batches_source_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    batch_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    schema_version: Mapped[str] = mapped_column(String(24), nullable=False, default="1.0.0")
    generator_version: Mapped[str] = mapped_column(String(24), nullable=False, default="0.4.0")
    random_seed: Mapped[int | None] = mapped_column(Integer, nullable=True)
    division_scopes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    parameters_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    quality_summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    record_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False, default=SYNTHETIC_DISCLAIMER)
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class ResearchSpecimen(Base):
    """Virtual rail or weld research specimen (never claiming real physical track identity)."""

    __tablename__ = "research_specimens"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_research_specimens_source_type",
        ),
        Index("ix_research_specimens_batch_div", "dataset_batch_id", "division_scope"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    specimen_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    specimen_type: Mapped[str] = mapped_column(String(32), nullable=False)
    corridor_label: Mapped[str] = mapped_column(String(80), nullable=False)
    chainage_index: Mapped[float] = mapped_column(Float, nullable=False)
    rail_side: Mapped[str] = mapped_column(String(8), nullable=False)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class InspectionRun(Base):
    """Successive USFD inspection cycle header for longitudinal comparison."""

    __tablename__ = "inspection_runs"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_inspection_runs_source_type",
        ),
        CheckConstraint(
            "exposure_index IS NULL OR exposure_index >= 0",
            name="ck_inspection_runs_exposure_nonneg",
        ),
        Index("ix_inspection_runs_batch_seq", "dataset_batch_id", "run_sequence"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    run_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    run_sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    run_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    inspection_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    operator_label: Mapped[str] = mapped_column(String(64), nullable=False)
    exposure_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class DefectObservation(Base):
    """Individual USFD observation using dimensionless demo indices and QA issue flags."""

    __tablename__ = "defect_observations"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_defect_observations_source_type",
        ),
        CheckConstraint(
            "size_index IS NULL OR size_index >= 0",
            name="ck_defect_observations_size_nonneg",
        ),
        CheckConstraint(
            "amplitude_index IS NULL OR amplitude_index >= 0",
            name="ck_defect_observations_amp_nonneg",
        ),
        Index("ix_defect_obs_batch_div", "dataset_batch_id", "division_scope"),
        Index("ix_defect_obs_run_specimen", "inspection_run_id", "specimen_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    obs_code: Mapped[str] = mapped_column(String(56), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    inspection_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("inspection_runs.id", ondelete="CASCADE"), nullable=False
    )
    specimen_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="SET NULL"), nullable=True
    )
    track_defect_uid: Mapped[str | None] = mapped_column(String(48), nullable=True, index=True)
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    chainage_index: Mapped[float] = mapped_column(Float, nullable=False)
    zone_label: Mapped[str] = mapped_column(String(24), nullable=False)
    defect_family: Mapped[str] = mapped_column(String(36), nullable=False)
    severity_label: Mapped[str] = mapped_column(String(24), nullable=False)
    size_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    amplitude_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_duplicate_flag: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_missing_data_flag: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    raw_payload_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class HistoricalInspectionRecord(Base):
    """Immutable raw snapshot archive preserving original record payloads for lineage."""

    __tablename__ = "historical_inspection_records"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_hist_insp_source_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    inspection_run_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("inspection_runs.id", ondelete="CASCADE"), nullable=False
    )
    source_obs_code: Mapped[str] = mapped_column(String(56), nullable=False, index=True)
    snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    payload_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    is_duplicate_candidate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class MaintenanceRecord(Base):
    """Maintenance history entries linked to virtual research specimens."""

    __tablename__ = "maintenance_records"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_maintenance_source_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    record_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="CASCADE"), nullable=False
    )
    specimen_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    action_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    outcome_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class ModelVersion(Base):
    """Model registry schema enforcing that synthetic models cannot claim field validation."""

    __tablename__ = "model_versions"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_model_versions_source_type",
        ),
        CheckConstraint(
            "NOT (data_source_type = 'synthetic' AND validated_for_field_use = true)",
            name="ck_model_versions_no_synthetic_field_claim",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    model_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    algorithm_name: Mapped[str] = mapped_column(String(80), nullable=False)
    version_tag: Mapped[str] = mapped_column(String(24), nullable=False)
    training_batch_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="SET NULL"), nullable=True
    )
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    validated_for_field_use: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    metrics_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False, default=SYNTHETIC_DISCLAIMER)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class PredictionRecord(Base):
    """Probabilistic research prediction records (populated in Phases 12–13)."""

    __tablename__ = "prediction_records"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_prediction_records_source_type",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    model_version_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("model_versions.id", ondelete="CASCADE"), nullable=False
    )
    specimen_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="CASCADE"), nullable=False
    )
    track_defect_uid: Mapped[str | None] = mapped_column(String(48), nullable=True, index=True)
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    horizon_runs: Mapped[int] = mapped_column(Integer, nullable=False)
    predicted_size_index: Mapped[float] = mapped_column(Float, nullable=False)
    interval_lower: Mapped[float | None] = mapped_column(Float, nullable=True)
    interval_upper: Mapped[float | None] = mapped_column(Float, nullable=True)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    disclaimer: Mapped[str] = mapped_column(Text, nullable=False, default=SYNTHETIC_DISCLAIMER)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class HumanReviewRecord(Base):
    """Human-in-the-loop engineering review decisions tied to authenticated reviewers."""

    __tablename__ = "human_review_records"
    __table_args__ = (
        CheckConstraint(
            "review_status IN ("
            "'PENDING_REVIEW','UNDER_REVIEW','ACKNOWLEDGED','DISMISSED_ARTIFACT')",
            name="ck_human_review_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    specimen_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="CASCADE"), nullable=False
    )
    observation_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("defect_observations.id", ondelete="SET NULL"), nullable=True
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    review_status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING_REVIEW")
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reviewer_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
