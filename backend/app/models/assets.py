"""Phase 05 Authorized Location, Track Hierarchy & Rail/Weld Asset Registry ORM models.

Public demonstration uses fictional/virtual locations only (`data_source_type='synthetic'`).
Real/restricted records carry explicit `is_restricted` and `required_clearance` flags and
are strictly filtered server-side by RBAC + ABAC + clearance level.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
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


class TrackLocation(Base):
    """Hierarchical track location node (ZONE -> DIVISION -> SECTION -> BLOCK)."""

    __tablename__ = "track_locations"
    __table_args__ = (
        CheckConstraint(
            "hierarchy_level IN ('ZONE', 'DIVISION', 'SECTION', 'BLOCK')",
            name="ck_track_locations_level",
        ),
        CheckConstraint(
            "track_line IN ('UP', 'DOWN', 'SINGLE', 'NA')",
            name="ck_track_locations_line",
        ),
        CheckConstraint(
            "required_clearance BETWEEN 1 AND 3",
            name="ck_track_locations_clearance",
        ),
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_track_locations_source_type",
        ),
        Index("ix_track_locations_div_level", "division_scope", "hierarchy_level"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    location_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    parent_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("track_locations.id", ondelete="RESTRICT"), nullable=True
    )
    hierarchy_level: Mapped[str] = mapped_column(String(16), nullable=False)
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    track_line: Mapped[str] = mapped_column(String(12), nullable=False, default="NA")
    sensitivity_tag: Mapped[str] = mapped_column(String(32), nullable=False, default="STANDARD")
    is_restricted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    required_clearance: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class RailWeldAsset(Base):
    """Structured rail and weld asset identity with lifecycle, verification, and provenance."""

    __tablename__ = "rail_weld_assets"
    __table_args__ = (
        CheckConstraint(
            "asset_class IN ('PLAIN_RAIL', 'AT_WELD', 'FB_WELD', 'SWITCH_CROSSING_VIRTUAL')",
            name="ck_rail_weld_assets_class",
        ),
        CheckConstraint(
            "rail_side IN ('LH', 'RH', 'BOTH')",
            name="ck_rail_weld_assets_side",
        ),
        CheckConstraint(
            "lifecycle_status IN ("
            "'ACTIVE','MONITORED','SCHEDULED_REPLACEMENT','REPLACED','ARCHIVED')",
            name="ck_rail_weld_assets_lifecycle",
        ),
        CheckConstraint(
            "verification_status IN ('UNVERIFIED', 'PENDING_REVIEW', 'ENGINEER_VERIFIED')",
            name="ck_rail_weld_assets_verification",
        ),
        CheckConstraint(
            "required_clearance BETWEEN 1 AND 3",
            name="ck_rail_weld_assets_clearance",
        ),
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_rail_weld_assets_source_type",
        ),
        Index("ix_rail_weld_assets_div_status", "division_scope", "lifecycle_status"),
        Index("ix_rail_weld_assets_location", "location_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    asset_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    location_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("track_locations.id", ondelete="RESTRICT"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    asset_class: Mapped[str] = mapped_column(String(32), nullable=False)
    rail_side: Mapped[str] = mapped_column(String(8), nullable=False, default="LH")
    chainage_index: Mapped[float] = mapped_column(Float, nullable=False)
    profile_label: Mapped[str] = mapped_column(
        String(64), nullable=False, default="VIRTUAL-PROFILE-SIM"
    )
    lifecycle_status: Mapped[str] = mapped_column(String(32), nullable=False, default="ACTIVE")
    verification_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="PENDING_REVIEW"
    )
    is_restricted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    required_clearance: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    linked_specimen_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("research_specimens.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    installed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )


class AssetMaintenanceEvent(Base):
    """Asset lifecycle and maintenance history timeline."""

    __tablename__ = "asset_maintenance_events"
    __table_args__ = (
        CheckConstraint(
            "data_source_type IN ('synthetic', 'authorized')",
            name="ck_asset_maint_source_type",
        ),
        Index("ix_asset_maint_asset_date", "asset_id", "event_date"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    asset_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("rail_weld_assets.id", ondelete="CASCADE"), nullable=False
    )
    division_scope: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    event_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    data_source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="synthetic")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
