"""Phase 06 import pipeline tables: import_jobs and import_row_errors.

Revision ID: 0004_phase06_imports
Revises: 0003_phase05_assets
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_phase06_imports"
down_revision: str | Sequence[str] | None = "0003_phase05_assets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "import_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("job_code", sa.String(length=48), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=True),
        sa.Column("filename", sa.String(length=180), nullable=False),
        sa.Column("file_format", sa.String(length=12), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("file_sha256", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("total_rows", sa.Integer(), nullable=False),
        sa.Column("valid_rows", sa.Integer(), nullable=False),
        sa.Column("error_rows", sa.Integer(), nullable=False),
        sa.Column("warning_rows", sa.Integer(), nullable=False),
        sa.Column("duplicate_rows", sa.Integer(), nullable=False),
        sa.Column("missing_rows", sa.Integer(), nullable=False),
        sa.Column("source_columns_json", sa.JSON(), nullable=False),
        sa.Column("field_mapping_json", sa.JSON(), nullable=False),
        sa.Column("raw_rows_json", sa.JSON(), nullable=False),
        sa.Column("validation_report_json", sa.JSON(), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("committed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "file_format IN ('csv', 'xlsx', 'json', 'manual')",
            name="ck_import_jobs_format",
        ),
        sa.CheckConstraint(
            "status IN ('PREVIEWED','VALIDATED','COMMITTED','FAILED_ROLLED_BACK','REJECTED')",
            name="ck_import_jobs_status",
        ),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_import_jobs_source_type",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("job_code"),
    )
    op.create_index("ix_import_jobs_job_code", "import_jobs", ["job_code"], unique=True)
    op.create_index("ix_import_jobs_div", "import_jobs", ["division_scope"])
    op.create_index("ix_import_jobs_status_div", "import_jobs", ["status", "division_scope"])

    op.create_table(
        "import_row_errors",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("import_job_id", sa.String(length=36), nullable=False),
        sa.Column("row_number", sa.Integer(), nullable=False),
        sa.Column("severity", sa.String(length=12), nullable=False),
        sa.Column("error_code", sa.String(length=40), nullable=False),
        sa.Column("field_name", sa.String(length=64), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("raw_excerpt", sa.String(length=240), nullable=False),
        sa.CheckConstraint(
            "severity IN ('ERROR', 'WARNING')",
            name="ck_import_row_errors_severity",
        ),
        sa.ForeignKeyConstraint(["import_job_id"], ["import_jobs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_import_row_errors_job_sev", "import_row_errors", ["import_job_id", "severity"]
    )


def downgrade() -> None:
    op.drop_index("ix_import_row_errors_job_sev", table_name="import_row_errors")
    op.drop_table("import_row_errors")

    op.drop_index("ix_import_jobs_status_div", table_name="import_jobs")
    op.drop_index("ix_import_jobs_div", table_name="import_jobs")
    op.drop_index("ix_import_jobs_job_code", table_name="import_jobs")
    op.drop_table("import_jobs")
