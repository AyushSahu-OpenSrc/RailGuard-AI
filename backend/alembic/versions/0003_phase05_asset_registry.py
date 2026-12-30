"""Phase 05 asset registry: track_locations, rail_weld_assets, asset_maintenance_events.

Revision ID: 0003_phase05_assets
Revises: 0002_phase04_research
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_phase05_assets"
down_revision: str | Sequence[str] | None = "0002_phase04_research"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "track_locations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("location_code", sa.String(length=48), nullable=False),
        sa.Column("parent_id", sa.String(length=36), nullable=True),
        sa.Column("hierarchy_level", sa.String(length=16), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("track_line", sa.String(length=12), nullable=False),
        sa.Column("sensitivity_tag", sa.String(length=32), nullable=False),
        sa.Column("is_restricted", sa.Boolean(), nullable=False),
        sa.Column("required_clearance", sa.Integer(), nullable=False),
        sa.Column("is_archived", sa.Boolean(), nullable=False),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "hierarchy_level IN ('ZONE', 'DIVISION', 'SECTION', 'BLOCK')",
            name="ck_track_locations_level",
        ),
        sa.CheckConstraint(
            "track_line IN ('UP', 'DOWN', 'SINGLE', 'NA')",
            name="ck_track_locations_line",
        ),
        sa.CheckConstraint(
            "required_clearance BETWEEN 1 AND 3",
            name="ck_track_locations_clearance",
        ),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_track_locations_source_type",
        ),
        sa.ForeignKeyConstraint(["parent_id"], ["track_locations.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("location_code"),
    )
    op.create_index("ix_track_locations_code", "track_locations", ["location_code"], unique=True)
    op.create_index("ix_track_locations_div", "track_locations", ["division_scope"])
    op.create_index(
        "ix_track_locations_div_level", "track_locations", ["division_scope", "hierarchy_level"]
    )

    op.create_table(
        "rail_weld_assets",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("asset_code", sa.String(length=48), nullable=False),
        sa.Column("location_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("asset_class", sa.String(length=32), nullable=False),
        sa.Column("rail_side", sa.String(length=8), nullable=False),
        sa.Column("chainage_index", sa.Float(), nullable=False),
        sa.Column("profile_label", sa.String(length=64), nullable=False),
        sa.Column("lifecycle_status", sa.String(length=32), nullable=False),
        sa.Column("verification_status", sa.String(length=24), nullable=False),
        sa.Column("is_restricted", sa.Boolean(), nullable=False),
        sa.Column("required_clearance", sa.Integer(), nullable=False),
        sa.Column("linked_specimen_id", sa.String(length=36), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("installed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "asset_class IN ('PLAIN_RAIL', 'AT_WELD', 'FB_WELD', 'SWITCH_CROSSING_VIRTUAL')",
            name="ck_rail_weld_assets_class",
        ),
        sa.CheckConstraint(
            "rail_side IN ('LH', 'RH', 'BOTH')",
            name="ck_rail_weld_assets_side",
        ),
        sa.CheckConstraint(
            "lifecycle_status IN ("
            "'ACTIVE','MONITORED','SCHEDULED_REPLACEMENT','REPLACED','ARCHIVED')",
            name="ck_rail_weld_assets_lifecycle",
        ),
        sa.CheckConstraint(
            "verification_status IN ('UNVERIFIED', 'PENDING_REVIEW', 'ENGINEER_VERIFIED')",
            name="ck_rail_weld_assets_verification",
        ),
        sa.CheckConstraint(
            "required_clearance BETWEEN 1 AND 3",
            name="ck_rail_weld_assets_clearance",
        ),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_rail_weld_assets_source_type",
        ),
        sa.ForeignKeyConstraint(["location_id"], ["track_locations.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["linked_specimen_id"], ["research_specimens.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("asset_code"),
    )
    op.create_index("ix_rail_weld_assets_code", "rail_weld_assets", ["asset_code"], unique=True)
    op.create_index("ix_rail_weld_assets_div", "rail_weld_assets", ["division_scope"])
    op.create_index(
        "ix_rail_weld_assets_div_status", "rail_weld_assets", ["division_scope", "lifecycle_status"]
    )
    op.create_index("ix_rail_weld_assets_location", "rail_weld_assets", ["location_id"])

    op.create_table(
        "asset_maintenance_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("asset_id", sa.String(length=36), nullable=False),
        sa.Column("division_scope", sa.String(length=16), nullable=False),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("event_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("recorded_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("data_source_type", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_asset_maint_source_type",
        ),
        sa.ForeignKeyConstraint(["asset_id"], ["rail_weld_assets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recorded_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_asset_maint_div", "asset_maintenance_events", ["division_scope"])
    op.create_index(
        "ix_asset_maint_asset_date", "asset_maintenance_events", ["asset_id", "event_date"]
    )


def downgrade() -> None:
    op.drop_index("ix_asset_maint_asset_date", table_name="asset_maintenance_events")
    op.drop_index("ix_asset_maint_div", table_name="asset_maintenance_events")
    op.drop_table("asset_maintenance_events")

    op.drop_index("ix_rail_weld_assets_location", table_name="rail_weld_assets")
    op.drop_index("ix_rail_weld_assets_div_status", table_name="rail_weld_assets")
    op.drop_index("ix_rail_weld_assets_div", table_name="rail_weld_assets")
    op.drop_index("ix_rail_weld_assets_code", table_name="rail_weld_assets")
    op.drop_table("rail_weld_assets")

    op.drop_index("ix_track_locations_div_level", table_name="track_locations")
    op.drop_index("ix_track_locations_div", table_name="track_locations")
    op.drop_index("ix_track_locations_code", table_name="track_locations")
    op.drop_table("track_locations")
