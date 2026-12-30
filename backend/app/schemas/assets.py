"""Pydantic schemas for Phase 05 Track Hierarchy, Locations, and Rail/Weld Asset Registry."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

HierarchyLevel = Literal["ZONE", "DIVISION", "SECTION", "BLOCK"]
TrackLine = Literal["UP", "DOWN", "SINGLE", "NA"]
SensitivityTag = Literal[
    "STANDARD", "BRIDGE_ZONE", "TUNNEL_ZONE", "RAIL_END_ZONE", "RESTRICTED_DEMO"
]
AssetClass = Literal["PLAIN_RAIL", "AT_WELD", "FB_WELD", "SWITCH_CROSSING_VIRTUAL"]
RailSide = Literal["LH", "RH", "BOTH"]
LifecycleStatus = Literal["ACTIVE", "MONITORED", "SCHEDULED_REPLACEMENT", "REPLACED", "ARCHIVED"]
VerificationStatus = Literal["UNVERIFIED", "PENDING_REVIEW", "ENGINEER_VERIFIED"]


class LocationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    location_code: str = Field(min_length=3, max_length=48, pattern=r"^[A-Za-z0-9_-]+$")
    parent_id: str | None = None
    hierarchy_level: HierarchyLevel
    division_scope: str = Field(min_length=2, max_length=12)
    name: str = Field(min_length=2, max_length=120)
    track_line: TrackLine = "NA"
    sensitivity_tag: SensitivityTag = "STANDARD"
    is_restricted: bool = False
    required_clearance: int = Field(default=1, ge=1, le=3)


class LocationUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    track_line: TrackLine | None = None
    sensitivity_tag: SensitivityTag | None = None
    is_restricted: bool | None = None
    required_clearance: int | None = Field(default=None, ge=1, le=3)
    is_archived: bool | None = None


class LocationResponse(BaseModel):
    id: str
    location_code: str
    parent_id: str | None
    hierarchy_level: str
    division_scope: str
    name: str
    track_line: str
    sensitivity_tag: str
    is_restricted: bool
    required_clearance: int
    is_archived: bool
    data_source_type: str
    asset_count: int = 0
    created_at: datetime


class LocationTreeNode(LocationResponse):
    children: list["LocationTreeNode"] = Field(default_factory=list)


class AssetCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_code: str = Field(min_length=3, max_length=48, pattern=r"^[A-Za-z0-9_-]+$")
    location_id: str
    asset_class: AssetClass
    rail_side: RailSide = "LH"
    chainage_index: float = Field(ge=0.0, le=100_000.0)
    profile_label: str = Field(default="VIRTUAL-PROFILE-SIM", min_length=2, max_length=64)
    lifecycle_status: LifecycleStatus = "ACTIVE"
    verification_status: VerificationStatus = "PENDING_REVIEW"
    is_restricted: bool = False
    required_clearance: int = Field(default=1, ge=1, le=3)
    linked_specimen_id: str | None = None
    notes: str = Field(default="", max_length=1000)


class AssetUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_class: AssetClass | None = None
    rail_side: RailSide | None = None
    chainage_index: float | None = Field(default=None, ge=0.0, le=100_000.0)
    profile_label: str | None = Field(default=None, min_length=2, max_length=64)
    lifecycle_status: LifecycleStatus | None = None
    verification_status: VerificationStatus | None = None
    is_restricted: bool | None = None
    required_clearance: int | None = Field(default=None, ge=1, le=3)
    linked_specimen_id: str | None = None
    notes: str | None = Field(default=None, max_length=1000)


class AssetMaintenanceCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_type: Literal[
        "PREVENTIVE_CHECK",
        "CLAMP_PROTECTION",
        "REPLACEMENT_RECORDED",
        "INSPECTION_LINKED",
        "STATUS_UPDATE",
        "VERIFICATION_NOTE",
    ]
    summary: str = Field(min_length=3, max_length=500)


class AssetMaintenanceResponse(BaseModel):
    id: str
    asset_id: str
    event_type: str
    event_date: datetime
    summary: str
    recorded_by_user_id: str | None
    data_source_type: str


class AssetSummaryResponse(BaseModel):
    id: str
    asset_code: str
    location_id: str
    location_code: str
    location_name: str
    division_scope: str
    asset_class: str
    rail_side: str
    chainage_index: float
    profile_label: str
    lifecycle_status: str
    verification_status: str
    is_restricted: bool
    required_clearance: int
    linked_specimen_id: str | None
    data_source_type: str
    archived_at: datetime | None
    updated_at: datetime


class AssetListResponse(BaseModel):
    items: list[AssetSummaryResponse]
    total: int
    limit: int
    offset: int
    summary_counts: dict[str, int]


class LinkedObservationSummary(BaseModel):
    id: str
    obs_code: str
    run_sequence: int | None
    severity_label: str
    size_index: float | None
    amplitude_index: float | None
    has_missing_data_flag: bool
    is_duplicate_flag: bool


class AssetProfileResponse(AssetSummaryResponse):
    notes: str
    installed_at: datetime
    created_at: datetime
    location_breadcrumb: list[str]
    maintenance_events: list[AssetMaintenanceResponse]
    linked_observations: list[LinkedObservationSummary]
    disclaimer: str


class SeedVirtualAssetsResponse(BaseModel):
    created_locations: int
    created_assets: int
    message: str
