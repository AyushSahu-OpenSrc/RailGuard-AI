"""Phase 06 import jobs and structured per-row validation error ORM models."""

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


class ImportJob(Base):
    """Tracks secure CSV/XLSX/JSON/manual import previews, validation, and commit state."""

    __tablename__ = "import_jobs"
    __table_args__ = (
        CheckConstraint(
            "file_format IN ('csv', 'xlsx', 'json', 'manual')",
            name="ck_import_jobs_format",
        ),
        CheckConstraint(
            "status IN ('PREVIEWED','VALIDATED','COMMITTED','FAILED_ROLLED_BACK','REJECTED')",
            name="ck_import_jobs_status",
        ),
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_import_jobs_source_type",
        ),
        Index("ix_import_jobs_status_div", "status", "division_scope"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    job_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    dataset_batch_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("dataset_batches.id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(180), nullable=False)
    file_format: Mapped[str] = mapped_column(String(12), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PREVIEWED")
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")

    total_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    valid_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    warning_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    missing_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    source_columns_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    field_mapping_json: Mapped[dict[str, str]] = mapped_column(JSON, nullable=False, default=dict)
    raw_rows_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    validation_report_json: Mapped[dict[str, Any]] = mapped_column(
        JSON, nullable=False, default=dict
    )

    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    committed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ImportRowError(Base):
    """Per-row structured validation error or warning produced during import validation."""

    __tablename__ = "import_row_errors"
    __table_args__ = (
        CheckConstraint(
            "severity IN ('ERROR', 'WARNING')",
            name="ck_import_row_errors_severity",
        ),
        Index("ix_import_row_errors_job_sev", "import_job_id", "severity"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    import_job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("import_jobs.id", ondelete="CASCADE"), nullable=False
    )
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    severity: Mapped[str] = mapped_column(String(12), nullable=False)
    error_code: Mapped[str] = mapped_column(String(40), nullable=False)
    field_name: Mapped[str] = mapped_column(String(64), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    raw_excerpt: Mapped[str] = mapped_column(String(240), nullable=False, default="")
