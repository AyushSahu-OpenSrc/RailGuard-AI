"""Phase 07 comparison tables: comparison_runs and comparison_match_items.

Revision ID: 0005_phase07_comparison
Revises: 0004_phase06_imports
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_phase07_comparison"
down_revision: str | Sequence[str] | None = "0004_phase06_imports"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "comparison_runs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("comparison_code", sa.String(length=48), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("baseline_run_id", sa.String(length=36), nullable=False),
        sa.Column("target_run_id", sa.String(length=36), nullable=False),
        sa.Column("algorithm", sa.String(length=24), nullable=False),
        sa.Column("chainage_tolerance", sa.Float(), nullable=False),
        sa.Column("ambiguity_margin", sa.Float(), nullable=False),
        sa.Column("summary_json", sa.JSON(), nullable=False),
        sa.Column("evaluation_json", sa.JSON(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "algorithm IN ('EXACT_ID', 'GREEDY_PROXIMITY', 'OPTIMAL_HUNGARIAN')",
            name="ck_comparison_runs_algo",
        ),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_comparison_runs_source_type",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["baseline_run_id"], ["inspection_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["target_run_id"], ["inspection_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("comparison_code"),
    )
    op.create_index("ix_comparison_runs_code", "comparison_runs", ["comparison_code"], unique=True)
    op.create_index("ix_comparison_runs_div", "comparison_runs", ["division_scope"])
    op.create_index(
        "ix_comparison_runs_batch_div", "comparison_runs", ["dataset_batch_id", "division_scope"]
    )

    op.create_table(
        "comparison_match_items",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("comparison_run_id", sa.String(length=36), nullable=False),
        sa.Column("baseline_obs_id", sa.String(length=36), nullable=True),
        sa.Column("target_obs_id", sa.String(length=36), nullable=True),
        sa.Column("match_status", sa.String(length=32), nullable=False),
        sa.Column("match_method", sa.String(length=24), nullable=False),
        sa.Column("confidence_score", sa.Float(), nullable=False),
        sa.Column("spatial_delta", sa.Float(), nullable=True),
        sa.Column("size_delta", sa.Float(), nullable=True),
        sa.Column("amplitude_delta", sa.Float(), nullable=True),
        sa.Column("reason_text", sa.Text(), nullable=False),
        sa.Column("is_duplicate_involved", sa.Boolean(), nullable=False),
        sa.Column("has_missing_data", sa.Boolean(), nullable=False),
        sa.Column("inconsistent_asset_ref", sa.Boolean(), nullable=False),
        sa.Column("ground_truth_correct", sa.Boolean(), nullable=True),
        sa.Column("review_decision", sa.String(length=16), nullable=False),
        sa.Column("review_rationale", sa.Text(), nullable=False),
        sa.Column("reviewed_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "match_status IN ("
            "'MATCHED','NEW_OBSERVATION','MISSING_FROM_TARGET',"
            "'AMBIGUOUS_REVIEW_REQUIRED','CONFIRMED_MANUAL','REJECTED_MANUAL')",
            name="ck_comp_items_status",
        ),
        sa.CheckConstraint(
            "review_decision IN ('PENDING', 'CONFIRMED', 'REJECTED')",
            name="ck_comp_items_review",
        ),
        sa.ForeignKeyConstraint(["comparison_run_id"], ["comparison_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["baseline_obs_id"], ["defect_observations.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["target_obs_id"], ["defect_observations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_comp_items_run_status", "comparison_match_items", ["comparison_run_id", "match_status"]
    )


def downgrade() -> None:
    op.drop_index("ix_comp_items_run_status", table_name="comparison_match_items")
    op.drop_table("comparison_match_items")

    op.drop_index("ix_comparison_runs_batch_div", table_name="comparison_runs")
    op.drop_index("ix_comparison_runs_div", table_name="comparison_runs")
    op.drop_index("ix_comparison_runs_code", table_name="comparison_runs")
    op.drop_table("comparison_runs")
