"""Phase 08 schema: trend_analysis_runs and trend_track_results tables.

Revision ID: 0006_phase08_trends
Revises: 0005_phase07_comparison
Create Date: 2026-12-30
"""

import sqlalchemy as sa
from alembic import op

revision = "0006_phase08_trends"
down_revision = "0005_phase07_comparison"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trend_analysis_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("analysis_code", sa.String(length=48), nullable=False, unique=True),
        sa.Column(
            "dataset_batch_id",
            sa.String(length=36),
            sa.ForeignKey("dataset_batches.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("grouping_mode", sa.String(length=24), nullable=False),
        sa.Column("noise_floor", sa.Float(), nullable=False),
        sa.Column("significance_alpha", sa.Float(), nullable=False),
        sa.Column("change_threshold", sa.Float(), nullable=False),
        sa.Column("summary_json", sa.JSON(), nullable=False),
        sa.Column("transition_matrix_json", sa.JSON(), nullable=False),
        sa.Column("cohorts_json", sa.JSON(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "grouping_mode IN ('TRACK_DEFECT_UID', 'SPECIMEN_CODE')",
            name="ck_trend_runs_grouping",
        ),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_trend_runs_source_type",
        ),
    )
    op.create_index("ix_trend_runs_analysis_code", "trend_analysis_runs", ["analysis_code"])
    op.create_index(
        "ix_trend_runs_batch_div",
        "trend_analysis_runs",
        ["dataset_batch_id", "division_scope"],
    )

    op.create_table(
        "trend_track_results",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "trend_run_id",
            sa.String(length=36),
            sa.ForeignKey("trend_analysis_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("track_key", sa.String(length=64), nullable=False),
        sa.Column(
            "specimen_id",
            sa.String(length=36),
            sa.ForeignKey("research_specimens.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("specimen_code", sa.String(length=48), nullable=True),
        sa.Column(
            "latest_obs_id",
            sa.String(length=36),
            sa.ForeignKey("defect_observations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("specimen_type", sa.String(length=32), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("zone_label", sa.String(length=24), nullable=False),
        sa.Column("defect_family", sa.String(length=36), nullable=False),
        sa.Column("usable_points", sa.Integer(), nullable=False),
        sa.Column("excluded_duplicates", sa.Integer(), nullable=False),
        sa.Column("excluded_missing", sa.Integer(), nullable=False),
        sa.Column("latest_size_index", sa.Float(), nullable=True),
        sa.Column("latest_severity", sa.String(length=24), nullable=False),
        sa.Column("total_size_change", sa.Float(), nullable=True),
        sa.Column("ols_slope_per_run", sa.Float(), nullable=True),
        sa.Column("ols_intercept", sa.Float(), nullable=True),
        sa.Column("ols_r_squared", sa.Float(), nullable=True),
        sa.Column("theil_sen_slope_per_run", sa.Float(), nullable=True),
        sa.Column("slope_per_exposure", sa.Float(), nullable=True),
        sa.Column("slope_per_90d", sa.Float(), nullable=True),
        sa.Column("residual_std", sa.Float(), nullable=True),
        sa.Column("mk_s_stat", sa.Integer(), nullable=True),
        sa.Column("mk_z_score", sa.Float(), nullable=True),
        sa.Column("mk_p_value", sa.Float(), nullable=True),
        sa.Column("trend_classification", sa.String(length=32), nullable=False),
        sa.Column("change_detected", sa.Boolean(), nullable=False),
        sa.Column("change_event_count", sa.Integer(), nullable=False),
        sa.Column("max_severity_escalated", sa.Boolean(), nullable=False),
        sa.Column("points_json", sa.JSON(), nullable=False),
        sa.Column("change_events_json", sa.JSON(), nullable=False),
        sa.Column("explanation_text", sa.Text(), nullable=False),
        sa.Column(
            "flagged_review_id",
            sa.String(length=36),
            sa.ForeignKey("human_review_records.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.CheckConstraint(
            "trend_classification IN ("
            "'ACCELERATING_GROWTH','STEADY_GROWTH','POSSIBLE_GROWTH_NOISY',"
            "'STABLE_WITHIN_NOISE','DECREASING_OR_ARTIFACT',"
            "'VOLATILE_OR_ANOMALOUS','INSUFFICIENT_DATA')",
            name="ck_trend_tracks_class",
        ),
    )
    op.create_index("ix_trend_tracks_track_key", "trend_track_results", ["track_key"])
    op.create_index(
        "ix_trend_tracks_run_class",
        "trend_track_results",
        ["trend_run_id", "trend_classification"],
    )


def downgrade() -> None:
    op.drop_index("ix_trend_tracks_run_class", table_name="trend_track_results")
    op.drop_index("ix_trend_tracks_track_key", table_name="trend_track_results")
    op.drop_table("trend_track_results")
    op.drop_index("ix_trend_runs_batch_div", table_name="trend_analysis_runs")
    op.drop_index("ix_trend_runs_analysis_code", table_name="trend_analysis_runs")
    op.drop_table("trend_analysis_runs")
