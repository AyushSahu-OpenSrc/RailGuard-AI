"""Phase 04 research schema: provenance, specimens, runs, observations, history, ML & reviews.

Revision ID: 0002_phase04_research
Revises: 0001_phase03_security
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_phase04_research"
down_revision: str | Sequence[str] | None = "0001_phase03_security"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "dataset_batches",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("batch_code", sa.String(length=48), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("schema_version", sa.String(length=24), nullable=False),
        sa.Column("generator_version", sa.String(length=24), nullable=False),
        sa.Column("random_seed", sa.Integer(), nullable=True),
        sa.Column("division_scopes", sa.JSON(), nullable=False),
        sa.Column("parameters_json", sa.JSON(), nullable=False),
        sa.Column("quality_summary_json", sa.JSON(), nullable=False),
        sa.Column("record_count", sa.Integer(), nullable=False),
        sa.Column("disclaimer", sa.Text(), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_dataset_batches_source_type",
        ),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("batch_code"),
    )
    op.create_index("ix_dataset_batches_batch_code", "dataset_batches", ["batch_code"], unique=True)

    op.create_table(
        "research_specimens",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("specimen_code", sa.String(length=48), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("specimen_type", sa.String(length=32), nullable=False),
        sa.Column("corridor_label", sa.String(length=80), nullable=False),
        sa.Column("chainage_index", sa.Float(), nullable=False),
        sa.Column("rail_side", sa.String(length=8), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_research_specimens_source_type",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("specimen_code"),
    )
    op.create_index(
        "ix_research_specimens_code", "research_specimens", ["specimen_code"], unique=True
    )
    op.create_index("ix_research_specimens_div", "research_specimens", ["division_scope"])
    op.create_index(
        "ix_research_specimens_batch_div",
        "research_specimens",
        ["dataset_batch_id", "division_scope"],
    )

    op.create_table(
        "inspection_runs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("run_code", sa.String(length=48), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("run_sequence", sa.Integer(), nullable=False),
        sa.Column("run_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("inspection_mode", sa.String(length=32), nullable=False),
        sa.Column("operator_label", sa.String(length=64), nullable=False),
        sa.Column("exposure_index", sa.Float(), nullable=True),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_inspection_runs_source_type",
        ),
        sa.CheckConstraint(
            "exposure_index IS NULL OR exposure_index >= 0",
            name="ck_inspection_runs_exposure_nonneg",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_code"),
    )
    op.create_index("ix_inspection_runs_run_code", "inspection_runs", ["run_code"], unique=True)
    op.create_index("ix_inspection_runs_div", "inspection_runs", ["division_scope"])
    op.create_index(
        "ix_inspection_runs_batch_seq", "inspection_runs", ["dataset_batch_id", "run_sequence"]
    )

    op.create_table(
        "defect_observations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("obs_code", sa.String(length=56), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("inspection_run_id", sa.String(length=36), nullable=False),
        sa.Column("specimen_id", sa.String(length=36), nullable=True),
        sa.Column("track_defect_uid", sa.String(length=48), nullable=True),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("chainage_index", sa.Float(), nullable=False),
        sa.Column("zone_label", sa.String(length=24), nullable=False),
        sa.Column("defect_family", sa.String(length=36), nullable=False),
        sa.Column("severity_label", sa.String(length=24), nullable=False),
        sa.Column("size_index", sa.Float(), nullable=True),
        sa.Column("amplitude_index", sa.Float(), nullable=True),
        sa.Column("is_duplicate_flag", sa.Boolean(), nullable=False),
        sa.Column("has_missing_data_flag", sa.Boolean(), nullable=False),
        sa.Column("raw_payload_hash", sa.String(length=64), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_defect_observations_source_type",
        ),
        sa.CheckConstraint(
            "size_index IS NULL OR size_index >= 0",
            name="ck_defect_observations_size_nonneg",
        ),
        sa.CheckConstraint(
            "amplitude_index IS NULL OR amplitude_index >= 0",
            name="ck_defect_observations_amp_nonneg",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inspection_run_id"], ["inspection_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["specimen_id"], ["research_specimens.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("obs_code"),
    )
    op.create_index("ix_defect_obs_obs_code", "defect_observations", ["obs_code"], unique=True)
    op.create_index(
        "ix_defect_obs_batch_div", "defect_observations", ["dataset_batch_id", "division_scope"]
    )
    op.create_index(
        "ix_defect_obs_run_specimen", "defect_observations", ["inspection_run_id", "specimen_id"]
    )
    op.create_index("ix_defect_obs_track_uid", "defect_observations", ["track_defect_uid"])

    op.create_table(
        "historical_inspection_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("inspection_run_id", sa.String(length=36), nullable=False),
        sa.Column("source_obs_code", sa.String(length=56), nullable=False),
        sa.Column("snapshot_json", sa.JSON(), nullable=False),
        sa.Column("payload_sha256", sa.String(length=64), nullable=False),
        sa.Column("is_duplicate_candidate", sa.Boolean(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("ingested_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_hist_insp_source_type",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["inspection_run_id"], ["inspection_runs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_hist_insp_batch", "historical_inspection_records", ["dataset_batch_id"])
    op.create_index("ix_hist_insp_obs_code", "historical_inspection_records", ["source_obs_code"])
    op.create_index("ix_hist_insp_sha", "historical_inspection_records", ["payload_sha256"])

    op.create_table(
        "maintenance_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("record_code", sa.String(length=48), nullable=False),
        sa.Column("dataset_batch_id", sa.String(length=36), nullable=False),
        sa.Column("specimen_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("action_type", sa.String(length=32), nullable=False),
        sa.Column("action_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("outcome_notes", sa.Text(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_maintenance_source_type",
        ),
        sa.ForeignKeyConstraint(["dataset_batch_id"], ["dataset_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["specimen_id"], ["research_specimens.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("record_code"),
    )
    op.create_index(
        "ix_maintenance_record_code", "maintenance_records", ["record_code"], unique=True
    )
    op.create_index("ix_maintenance_div", "maintenance_records", ["division_scope"])

    op.create_table(
        "model_versions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("model_code", sa.String(length=48), nullable=False),
        sa.Column("algorithm_name", sa.String(length=80), nullable=False),
        sa.Column("version_tag", sa.String(length=24), nullable=False),
        sa.Column("training_batch_id", sa.String(length=36), nullable=True),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("validated_for_field_use", sa.Boolean(), nullable=False),
        sa.Column("metrics_json", sa.JSON(), nullable=False),
        sa.Column("disclaimer", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_model_versions_source_type",
        ),
        sa.CheckConstraint(
            "NOT (data_source_type = 'synthetic' AND validated_for_field_use = true)",
            name="ck_model_versions_no_synthetic_field_claim",
        ),
        sa.ForeignKeyConstraint(["training_batch_id"], ["dataset_batches.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("model_code"),
    )
    op.create_index("ix_model_versions_code", "model_versions", ["model_code"], unique=True)

    op.create_table(
        "prediction_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("model_version_id", sa.String(length=36), nullable=False),
        sa.Column("specimen_id", sa.String(length=36), nullable=False),
        sa.Column("track_defect_uid", sa.String(length=48), nullable=True),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("horizon_runs", sa.Integer(), nullable=False),
        sa.Column("predicted_size_index", sa.Float(), nullable=False),
        sa.Column("interval_lower", sa.Float(), nullable=True),
        sa.Column("interval_upper", sa.Float(), nullable=True),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("disclaimer", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_prediction_records_source_type",
        ),
        sa.ForeignKeyConstraint(["model_version_id"], ["model_versions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["specimen_id"], ["research_specimens.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_prediction_records_div", "prediction_records", ["division_scope"])
    op.create_index("ix_prediction_records_uid", "prediction_records", ["track_defect_uid"])

    op.create_table(
        "human_review_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("specimen_id", sa.String(length=36), nullable=False),
        sa.Column("observation_id", sa.String(length=36), nullable=True),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("review_status", sa.String(length=32), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("reviewer_user_id", sa.String(length=36), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "review_status IN ("
            "'PENDING_REVIEW','UNDER_REVIEW','ACKNOWLEDGED','DISMISSED_ARTIFACT')",
            name="ck_human_review_status",
        ),
        sa.ForeignKeyConstraint(["specimen_id"], ["research_specimens.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["observation_id"], ["defect_observations.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["reviewer_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_human_review_div", "human_review_records", ["division_scope"])


def downgrade() -> None:
    op.drop_index("ix_human_review_div", table_name="human_review_records")
    op.drop_table("human_review_records")

    op.drop_index("ix_prediction_records_uid", table_name="prediction_records")
    op.drop_index("ix_prediction_records_div", table_name="prediction_records")
    op.drop_table("prediction_records")

    op.drop_index("ix_model_versions_code", table_name="model_versions")
    op.drop_table("model_versions")

    op.drop_index("ix_maintenance_div", table_name="maintenance_records")
    op.drop_index("ix_maintenance_record_code", table_name="maintenance_records")
    op.drop_table("maintenance_records")

    op.drop_index("ix_hist_insp_sha", table_name="historical_inspection_records")
    op.drop_index("ix_hist_insp_obs_code", table_name="historical_inspection_records")
    op.drop_index("ix_hist_insp_batch", table_name="historical_inspection_records")
    op.drop_table("historical_inspection_records")

    op.drop_index("ix_defect_obs_track_uid", table_name="defect_observations")
    op.drop_index("ix_defect_obs_run_specimen", table_name="defect_observations")
    op.drop_index("ix_defect_obs_batch_div", table_name="defect_observations")
    op.drop_index("ix_defect_obs_obs_code", table_name="defect_observations")
    op.drop_table("defect_observations")

    op.drop_index("ix_inspection_runs_batch_seq", table_name="inspection_runs")
    op.drop_index("ix_inspection_runs_div", table_name="inspection_runs")
    op.drop_index("ix_inspection_runs_run_code", table_name="inspection_runs")
    op.drop_table("inspection_runs")

    op.drop_index("ix_research_specimens_batch_div", table_name="research_specimens")
    op.drop_index("ix_research_specimens_div", table_name="research_specimens")
    op.drop_index("ix_research_specimens_code", table_name="research_specimens")
    op.drop_table("research_specimens")

    op.drop_index("ix_dataset_batches_batch_code", table_name="dataset_batches")
    op.drop_table("dataset_batches")
