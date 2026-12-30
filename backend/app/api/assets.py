"""Phase 05 Authorized Location, Track Hierarchy & Rail/Weld Asset Registry APIs."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import KNOWN_DIVISION_CODES, Permission, Role
from app.core.security import utc_now
from app.models.assets import AssetMaintenanceEvent, RailWeldAsset, TrackLocation
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DefectObservation,
    InspectionRun,
    ResearchSpecimen,
)
from app.models.security import User
from app.schemas.assets import (
    AssetCreateRequest,
    AssetListResponse,
    AssetMaintenanceCreateRequest,
    AssetMaintenanceResponse,
    AssetProfileResponse,
    AssetSummaryResponse,
    AssetUpdateRequest,
    LinkedObservationSummary,
    LocationCreateRequest,
    LocationResponse,
    LocationTreeNode,
    LocationUpdateRequest,
    SeedVirtualAssetsResponse,
)
from app.services.audit import append_audit_event

router = APIRouter(prefix="/api/v1", tags=["assets"])

ReadAssetsDep = Annotated[User, Depends(require_permission(Permission.ASSETS_READ))]
WriteAssetsDep = Annotated[User, Depends(require_permission(Permission.ASSETS_WRITE))]

_LEVEL_ORDER: dict[str, int] = {"ZONE": 0, "DIVISION": 1, "SECTION": 2, "BLOCK": 3}


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _can_access_record(
    user: User, division_scope: str, required_clearance: int, is_restricted: bool
) -> bool:
    allowed = _allowed_divisions(user)
    if allowed is not None and division_scope.strip().upper() not in allowed:
        return False
    if user.clearance_level < required_clearance:
        return False
    return not (is_restricted and user.role == Role.VIEWER.value)


def _ensure_division_writable(user: User, division: str, db: DbDep, request: Request) -> str:
    norm = division.strip().upper()
    if norm not in KNOWN_DIVISION_CODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown division code '{norm}'.",
        )
    allowed = _allowed_divisions(user)
    if allowed is not None and norm not in allowed:
        append_audit_event(
            db,
            action="assets.scope_denied",
            resource_type="division",
            resource_id=norm,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You are not authorized to modify records in division '{norm}'.",
        )
    return norm


def _build_breadcrumb(loc: TrackLocation, all_by_id: dict[str, TrackLocation]) -> list[str]:
    crumbs: list[str] = []
    current: TrackLocation | None = loc
    guard = 0
    while current is not None and guard < 10:
        crumbs.append(f"{current.location_code} ({current.name})")
        current = all_by_id.get(current.parent_id) if current.parent_id else None
        guard += 1
    crumbs.reverse()
    return crumbs


@router.get("/locations", response_model=list[LocationResponse])
def list_locations(
    user: ReadAssetsDep,
    db: DbDep,
    include_archived: bool = Query(default=False),
) -> list[LocationResponse]:
    """List authorized track hierarchy nodes filtered by ABAC division & clearance."""
    stmt = select(TrackLocation)
    if not include_archived:
        stmt = stmt.where(TrackLocation.is_archived.is_(False))
    rows = db.execute(stmt.order_by(TrackLocation.location_code)).scalars().all()
    counts = dict(
        db.execute(
            select(RailWeldAsset.location_id, func.count(RailWeldAsset.id))
            .where(RailWeldAsset.lifecycle_status != "ARCHIVED")
            .group_by(RailWeldAsset.location_id)
        ).all()
    )
    visible = [
        LocationResponse(
            id=r.id,
            location_code=r.location_code,
            parent_id=r.parent_id,
            hierarchy_level=r.hierarchy_level,
            division_scope=r.division_scope,
            name=r.name,
            track_line=r.track_line,
            sensitivity_tag=r.sensitivity_tag,
            is_restricted=r.is_restricted,
            required_clearance=r.required_clearance,
            is_archived=r.is_archived,
            data_source_type=r.data_source_type,
            asset_count=int(counts.get(r.id, 0)),
            created_at=r.created_at,
        )
        for r in rows
        if _can_access_record(user, r.division_scope, r.required_clearance, r.is_restricted)
    ]
    return visible


@router.get("/locations/hierarchy", response_model=list[LocationTreeNode])
def get_location_hierarchy(
    user: ReadAssetsDep,
    db: DbDep,
    include_archived: bool = Query(default=False),
) -> list[LocationTreeNode]:
    """Return nested virtual track hierarchy filtered strictly by caller ABAC & clearance."""
    flat = list_locations(user=user, db=db, include_archived=include_archived)
    nodes: dict[str, LocationTreeNode] = {
        loc.id: LocationTreeNode(**loc.model_dump(), children=[]) for loc in flat
    }
    roots: list[LocationTreeNode] = []
    for node in nodes.values():
        if node.parent_id and node.parent_id in nodes:
            nodes[node.parent_id].children.append(node)
        else:
            roots.append(node)
    return roots


@router.post("/locations", response_model=LocationResponse, status_code=status.HTTP_201_CREATED)
def create_location(
    payload: LocationCreateRequest,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> LocationResponse:
    """Create a fictional/virtual track hierarchy node inside authorized division scope."""
    division = _ensure_division_writable(user, payload.division_scope, db, request)
    code = payload.location_code.strip().upper()
    exists = db.execute(
        select(TrackLocation).where(TrackLocation.location_code == code)
    ).scalar_one_or_none()
    if exists is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Location code '{code}' already exists.",
        )

    if payload.parent_id:
        parent = db.execute(
            select(TrackLocation).where(TrackLocation.id == payload.parent_id)
        ).scalar_one_or_none()
        if parent is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent not found.")
        if _LEVEL_ORDER[payload.hierarchy_level] <= _LEVEL_ORDER[parent.hierarchy_level]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Child level '{payload.hierarchy_level}' must be below parent "
                    f"level '{parent.hierarchy_level}'."
                ),
            )

    loc = TrackLocation(
        location_code=code,
        parent_id=payload.parent_id,
        hierarchy_level=payload.hierarchy_level,
        division_scope=division,
        name=payload.name.strip(),
        track_line=payload.track_line,
        sensitivity_tag=payload.sensitivity_tag,
        is_restricted=payload.is_restricted,
        required_clearance=payload.required_clearance,
        data_source_type="synthetic",
        created_by_user_id=user.id,
    )
    db.add(loc)
    db.flush()
    append_audit_event(
        db,
        action="locations.created",
        resource_type="track_location",
        resource_id=loc.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "location_code": loc.location_code,
            "division_scope": loc.division_scope,
            "hierarchy_level": loc.hierarchy_level,
            "is_restricted": loc.is_restricted,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return LocationResponse(
        id=loc.id,
        location_code=loc.location_code,
        parent_id=loc.parent_id,
        hierarchy_level=loc.hierarchy_level,
        division_scope=loc.division_scope,
        name=loc.name,
        track_line=loc.track_line,
        sensitivity_tag=loc.sensitivity_tag,
        is_restricted=loc.is_restricted,
        required_clearance=loc.required_clearance,
        is_archived=loc.is_archived,
        data_source_type=loc.data_source_type,
        asset_count=0,
        created_at=loc.created_at,
    )


@router.patch("/locations/{location_id}", response_model=LocationResponse)
def update_location(
    location_id: str,
    payload: LocationUpdateRequest,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> LocationResponse:
    """Update or archive a track location node inside authorized scope."""
    loc = db.execute(
        select(TrackLocation).where(TrackLocation.id == location_id)
    ).scalar_one_or_none()
    if loc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location not found.")
    _ensure_division_writable(user, loc.division_scope, db, request)
    if not _can_access_record(user, loc.division_scope, loc.required_clearance, loc.is_restricted):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient clearance.")

    if payload.name is not None:
        loc.name = payload.name.strip()
    if payload.track_line is not None:
        loc.track_line = payload.track_line
    if payload.sensitivity_tag is not None:
        loc.sensitivity_tag = payload.sensitivity_tag
    if payload.is_restricted is not None:
        loc.is_restricted = payload.is_restricted
    if payload.required_clearance is not None:
        loc.required_clearance = payload.required_clearance
    if payload.is_archived is not None:
        loc.is_archived = payload.is_archived

    append_audit_event(
        db,
        action="locations.updated",
        resource_type="track_location",
        resource_id=loc.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"location_code": loc.location_code, "is_archived": loc.is_archived},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    asset_count = db.execute(
        select(func.count(RailWeldAsset.id)).where(
            RailWeldAsset.location_id == loc.id,
            RailWeldAsset.lifecycle_status != "ARCHIVED",
        )
    ).scalar_one()
    return LocationResponse(
        id=loc.id,
        location_code=loc.location_code,
        parent_id=loc.parent_id,
        hierarchy_level=loc.hierarchy_level,
        division_scope=loc.division_scope,
        name=loc.name,
        track_line=loc.track_line,
        sensitivity_tag=loc.sensitivity_tag,
        is_restricted=loc.is_restricted,
        required_clearance=loc.required_clearance,
        is_archived=loc.is_archived,
        data_source_type=loc.data_source_type,
        asset_count=int(asset_count),
        created_at=loc.created_at,
    )


@router.get("/assets", response_model=AssetListResponse)
def list_assets(
    user: ReadAssetsDep,
    db: DbDep,
    q: str | None = Query(default=None, max_length=64),
    division_scope: str | None = Query(default=None, max_length=12),
    location_id: str | None = Query(default=None, max_length=36),
    asset_class: str | None = Query(default=None, max_length=32),
    lifecycle_status: str | None = Query(default=None, max_length=32),
    verification_status: str | None = Query(default=None, max_length=24),
    include_archived: bool = Query(default=False),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AssetListResponse:
    """List, search, filter, and paginate ABAC- & clearance-scoped rail/weld assets."""
    allowed = _allowed_divisions(user)
    stmt = select(RailWeldAsset).where(RailWeldAsset.required_clearance <= user.clearance_level)
    if allowed is not None:
        stmt = stmt.where(RailWeldAsset.division_scope.in_(allowed))
    if not include_archived and lifecycle_status != "ARCHIVED":
        stmt = stmt.where(RailWeldAsset.lifecycle_status != "ARCHIVED")
    if division_scope:
        stmt = stmt.where(RailWeldAsset.division_scope == division_scope.strip().upper())
    if location_id:
        stmt = stmt.where(RailWeldAsset.location_id == location_id)
    if asset_class:
        stmt = stmt.where(RailWeldAsset.asset_class == asset_class.strip().upper())
    if lifecycle_status:
        stmt = stmt.where(RailWeldAsset.lifecycle_status == lifecycle_status.strip().upper())
    if verification_status:
        stmt = stmt.where(RailWeldAsset.verification_status == verification_status.strip().upper())
    if q and q.strip():
        needle = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                RailWeldAsset.asset_code.ilike(needle),
                RailWeldAsset.profile_label.ilike(needle),
                RailWeldAsset.notes.ilike(needle),
            )
        )

    all_matching = db.execute(stmt.order_by(RailWeldAsset.asset_code)).scalars().all()
    total = len(all_matching)
    page_rows = all_matching[offset : offset + limit]

    loc_map = {loc.id: loc for loc in db.execute(select(TrackLocation)).scalars().all()}

    summary_counts = {
        "total": total,
        "active": sum(1 for a in all_matching if a.lifecycle_status == "ACTIVE"),
        "monitored": sum(
            1 for a in all_matching if a.lifecycle_status in ("MONITORED", "SCHEDULED_REPLACEMENT")
        ),
        "verified": sum(1 for a in all_matching if a.verification_status == "ENGINEER_VERIFIED"),
    }

    items = [
        AssetSummaryResponse(
            id=a.id,
            asset_code=a.asset_code,
            location_id=a.location_id,
            location_code=loc_map[a.location_id].location_code
            if a.location_id in loc_map
            else "N/A",
            location_name=loc_map[a.location_id].name if a.location_id in loc_map else "Unknown",
            division_scope=a.division_scope,
            asset_class=a.asset_class,
            rail_side=a.rail_side,
            chainage_index=a.chainage_index,
            profile_label=a.profile_label,
            lifecycle_status=a.lifecycle_status,
            verification_status=a.verification_status,
            is_restricted=a.is_restricted,
            required_clearance=a.required_clearance,
            linked_specimen_id=a.linked_specimen_id,
            data_source_type=a.data_source_type,
            archived_at=a.archived_at,
            updated_at=a.updated_at,
        )
        for a in page_rows
    ]
    return AssetListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        summary_counts=summary_counts,
    )


@router.post("/assets", response_model=AssetProfileResponse, status_code=status.HTTP_201_CREATED)
def create_asset(
    payload: AssetCreateRequest,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> AssetProfileResponse:
    """Register a new virtual rail or weld asset with RBAC/ABAC verification."""
    loc = db.execute(
        select(TrackLocation).where(TrackLocation.id == payload.location_id)
    ).scalar_one_or_none()
    if loc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Location not found.")
    _ensure_division_writable(user, loc.division_scope, db, request)

    code = payload.asset_code.strip().upper()
    dup = db.execute(
        select(RailWeldAsset).where(RailWeldAsset.asset_code == code)
    ).scalar_one_or_none()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Asset code '{code}' already exists.",
        )

    if payload.linked_specimen_id:
        spec = db.execute(
            select(ResearchSpecimen).where(ResearchSpecimen.id == payload.linked_specimen_id)
        ).scalar_one_or_none()
        if spec is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Linked specimen not found."
            )

    asset = RailWeldAsset(
        asset_code=code,
        location_id=loc.id,
        division_scope=loc.division_scope,
        asset_class=payload.asset_class,
        rail_side=payload.rail_side,
        chainage_index=payload.chainage_index,
        profile_label=payload.profile_label.strip(),
        lifecycle_status=payload.lifecycle_status,
        verification_status=payload.verification_status,
        is_restricted=payload.is_restricted or loc.is_restricted,
        required_clearance=max(payload.required_clearance, loc.required_clearance),
        linked_specimen_id=payload.linked_specimen_id,
        notes=payload.notes.strip(),
        data_source_type="synthetic",
        created_by_user_id=user.id,
    )
    db.add(asset)
    db.flush()
    db.add(
        AssetMaintenanceEvent(
            asset_id=asset.id,
            division_scope=asset.division_scope,
            event_type="STATUS_UPDATE",
            summary=f"Asset registered as {asset.asset_class} ({asset.lifecycle_status}).",
            recorded_by_user_id=user.id,
            data_source_type="synthetic",
        )
    )
    append_audit_event(
        db,
        action="assets.created",
        resource_type="rail_weld_asset",
        resource_id=asset.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "asset_code": asset.asset_code,
            "division_scope": asset.division_scope,
            "asset_class": asset.asset_class,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _build_asset_profile(db, asset)


def _build_asset_profile(db: DbDep, asset: RailWeldAsset) -> AssetProfileResponse:
    all_locs = {loc.id: loc for loc in db.execute(select(TrackLocation)).scalars().all()}
    loc = all_locs.get(asset.location_id)
    breadcrumb = _build_breadcrumb(loc, all_locs) if loc else []

    maint = (
        db.execute(
            select(AssetMaintenanceEvent)
            .where(AssetMaintenanceEvent.asset_id == asset.id)
            .order_by(AssetMaintenanceEvent.event_date.desc())
        )
        .scalars()
        .all()
    )
    linked_obs: list[LinkedObservationSummary] = []
    if asset.linked_specimen_id:
        runs = {r.id: r.run_sequence for r in db.execute(select(InspectionRun)).scalars().all()}
        obs_rows = (
            db.execute(
                select(DefectObservation)
                .where(DefectObservation.specimen_id == asset.linked_specimen_id)
                .order_by(DefectObservation.obs_code)
            )
            .scalars()
            .all()
        )
        linked_obs = [
            LinkedObservationSummary(
                id=o.id,
                obs_code=o.obs_code,
                run_sequence=runs.get(o.inspection_run_id),
                severity_label=o.severity_label,
                size_index=o.size_index,
                amplitude_index=o.amplitude_index,
                has_missing_data_flag=o.has_missing_data_flag,
                is_duplicate_flag=o.is_duplicate_flag,
            )
            for o in obs_rows
        ]

    return AssetProfileResponse(
        id=asset.id,
        asset_code=asset.asset_code,
        location_id=asset.location_id,
        location_code=loc.location_code if loc else "N/A",
        location_name=loc.name if loc else "Unknown",
        division_scope=asset.division_scope,
        asset_class=asset.asset_class,
        rail_side=asset.rail_side,
        chainage_index=asset.chainage_index,
        profile_label=asset.profile_label,
        lifecycle_status=asset.lifecycle_status,
        verification_status=asset.verification_status,
        is_restricted=asset.is_restricted,
        required_clearance=asset.required_clearance,
        linked_specimen_id=asset.linked_specimen_id,
        data_source_type=asset.data_source_type,
        archived_at=asset.archived_at,
        updated_at=asset.updated_at,
        notes=asset.notes,
        installed_at=asset.installed_at,
        created_at=asset.created_at,
        location_breadcrumb=breadcrumb,
        maintenance_events=[
            AssetMaintenanceResponse.model_validate(m, from_attributes=True) for m in maint
        ],
        linked_observations=linked_obs,
        disclaimer=SYNTHETIC_DISCLAIMER,
    )


@router.get("/assets/{asset_id}", response_model=AssetProfileResponse)
def get_asset_profile(
    asset_id: str,
    request: Request,
    user: ReadAssetsDep,
    db: DbDep,
) -> AssetProfileResponse:
    """Retrieve full rail/weld profile with ABAC + restricted-clearance check."""
    asset = db.execute(
        select(RailWeldAsset).where(RailWeldAsset.id == asset_id)
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    if not _can_access_record(
        user, asset.division_scope, asset.required_clearance, asset.is_restricted
    ):
        append_audit_event(
            db,
            action="assets.read_denied",
            resource_type="rail_weld_asset",
            resource_id=asset.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            details={
                "division_scope": asset.division_scope,
                "required_clearance": asset.required_clearance,
            },
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to view this restricted or out-of-scope asset.",
        )
    return _build_asset_profile(db, asset)


@router.patch("/assets/{asset_id}", response_model=AssetProfileResponse)
def update_asset(
    asset_id: str,
    payload: AssetUpdateRequest,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> AssetProfileResponse:
    """Edit asset metadata, lifecycle status, or human verification status."""
    asset = db.execute(
        select(RailWeldAsset).where(RailWeldAsset.id == asset_id)
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    _ensure_division_writable(user, asset.division_scope, db, request)
    if not _can_access_record(
        user, asset.division_scope, asset.required_clearance, asset.is_restricted
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient clearance.")

    changes: list[str] = []
    if payload.asset_class is not None and payload.asset_class != asset.asset_class:
        asset.asset_class = payload.asset_class
        changes.append(f"class->{payload.asset_class}")
    if payload.rail_side is not None:
        asset.rail_side = payload.rail_side
    if payload.chainage_index is not None:
        asset.chainage_index = payload.chainage_index
    if payload.profile_label is not None:
        asset.profile_label = payload.profile_label.strip()
    if payload.lifecycle_status is not None and payload.lifecycle_status != asset.lifecycle_status:
        changes.append(f"status:{asset.lifecycle_status}->{payload.lifecycle_status}")
        asset.lifecycle_status = payload.lifecycle_status
        if payload.lifecycle_status == "ARCHIVED":
            asset.archived_at = utc_now()
    if (
        payload.verification_status is not None
        and payload.verification_status != asset.verification_status
    ):
        changes.append(f"verification:{asset.verification_status}->{payload.verification_status}")
        asset.verification_status = payload.verification_status
    if payload.is_restricted is not None:
        asset.is_restricted = payload.is_restricted
    if payload.required_clearance is not None:
        asset.required_clearance = payload.required_clearance
    if payload.linked_specimen_id is not None:
        asset.linked_specimen_id = payload.linked_specimen_id
    if payload.notes is not None:
        asset.notes = payload.notes.strip()

    if changes:
        db.add(
            AssetMaintenanceEvent(
                asset_id=asset.id,
                division_scope=asset.division_scope,
                event_type="VERIFICATION_NOTE"
                if any("verification" in c for c in changes)
                else "STATUS_UPDATE",
                summary=f"Updated asset ({', '.join(changes)}).",
                recorded_by_user_id=user.id,
                data_source_type="synthetic",
            )
        )

    append_audit_event(
        db,
        action="assets.updated",
        resource_type="rail_weld_asset",
        resource_id=asset.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"asset_code": asset.asset_code, "changes": changes},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _build_asset_profile(db, asset)


@router.post("/assets/{asset_id}/archive", response_model=AssetProfileResponse)
def archive_asset(
    asset_id: str,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> AssetProfileResponse:
    """Soft-archive a rail/weld asset while preserving historical audit lineage."""
    asset = db.execute(
        select(RailWeldAsset).where(RailWeldAsset.id == asset_id)
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    _ensure_division_writable(user, asset.division_scope, db, request)
    if asset.lifecycle_status != "ARCHIVED":
        asset.lifecycle_status = "ARCHIVED"
        asset.archived_at = utc_now()
        db.add(
            AssetMaintenanceEvent(
                asset_id=asset.id,
                division_scope=asset.division_scope,
                event_type="STATUS_UPDATE",
                summary="Asset soft-archived; historical observations retained.",
                recorded_by_user_id=user.id,
                data_source_type="synthetic",
            )
        )
    append_audit_event(
        db,
        action="assets.archived",
        resource_type="rail_weld_asset",
        resource_id=asset.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"asset_code": asset.asset_code},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _build_asset_profile(db, asset)


@router.post(
    "/assets/{asset_id}/maintenance",
    response_model=AssetMaintenanceResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_asset_maintenance(
    asset_id: str,
    payload: AssetMaintenanceCreateRequest,
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> AssetMaintenanceResponse:
    """Append a human-recorded maintenance event to an asset timeline."""
    asset = db.execute(
        select(RailWeldAsset).where(RailWeldAsset.id == asset_id)
    ).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")
    _ensure_division_writable(user, asset.division_scope, db, request)

    event = AssetMaintenanceEvent(
        asset_id=asset.id,
        division_scope=asset.division_scope,
        event_type=payload.event_type,
        summary=payload.summary.strip(),
        recorded_by_user_id=user.id,
        data_source_type="synthetic",
    )
    db.add(event)
    db.flush()
    append_audit_event(
        db,
        action="assets.maintenance_logged",
        resource_type="rail_weld_asset",
        resource_id=asset.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"asset_code": asset.asset_code, "event_type": payload.event_type},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return AssetMaintenanceResponse.model_validate(event, from_attributes=True)


@router.post("/assets/seed-virtual", response_model=SeedVirtualAssetsResponse)
def seed_virtual_hierarchy(
    request: Request,
    user: WriteAssetsDep,
    db: DbDep,
) -> SeedVirtualAssetsResponse:
    """Idempotently seed fictional virtual track hierarchy & rail/weld assets for demo."""
    allowed = _allowed_divisions(user)
    target_divs = (
        ["NR", "CR"] if allowed is None else sorted(d for d in ("NR", "CR") if d in allowed)
    )
    if not target_divs:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No authorized NR/CR division scope available for demo seeding.",
        )

    created_locs = 0
    created_assets = 0

    def ensure_loc(
        code: str,
        parent_id: str | None,
        level: str,
        div: str,
        name: str,
        line: str = "NA",
        sensitivity: str = "STANDARD",
        restricted: bool = False,
        clearance: int = 1,
    ) -> TrackLocation:
        nonlocal created_locs
        existing = db.execute(
            select(TrackLocation).where(TrackLocation.location_code == code)
        ).scalar_one_or_none()
        if existing is not None:
            return existing
        node = TrackLocation(
            location_code=code,
            parent_id=parent_id,
            hierarchy_level=level,
            division_scope=div,
            name=name,
            track_line=line,
            sensitivity_tag=sensitivity,
            is_restricted=restricted,
            required_clearance=clearance,
            data_source_type="synthetic",
            created_by_user_id=user.id,
        )
        db.add(node)
        db.flush()
        created_locs += 1
        return node

    base_date = datetime(2025, 3, 1, 9, 0, tzinfo=UTC)

    for div in target_divs:
        zone = ensure_loc(f"ZONE-V-{div}", None, "ZONE", div, f"Virtual Zone {div} (Research)")
        div_node = ensure_loc(f"DIV-V-{div}", zone.id, "DIVISION", div, f"Virtual Division {div}")
        sec_a = ensure_loc(
            f"SEC-V-{div}-A", div_node.id, "SECTION", div, f"Virtual Corridor {div}-Alpha"
        )
        blk_1 = ensure_loc(
            f"BLK-V-{div}-A01",
            sec_a.id,
            "BLOCK",
            div,
            f"Virtual Block {div}-A01 (Plain)",
            line="UP",
            sensitivity="STANDARD",
        )
        blk_2 = ensure_loc(
            f"BLK-V-{div}-A02",
            sec_a.id,
            "BLOCK",
            div,
            f"Virtual Bridge Approach {div}-A02",
            line="DOWN",
            sensitivity="BRIDGE_ZONE",
            restricted=True,
            clearance=2,
        )

        # Link to any existing virtual specimen in the same division
        specs = (
            db.execute(
                select(ResearchSpecimen)
                .where(ResearchSpecimen.division_scope == div)
                .order_by(ResearchSpecimen.specimen_code)
            )
            .scalars()
            .all()
        )

        asset_defs = [
            (
                f"AST-{div}-001",
                blk_1,
                "PLAIN_RAIL",
                "LH",
                104.25,
                "ACTIVE",
                "ENGINEER_VERIFIED",
                False,
                1,
                specs[0].id if len(specs) > 0 else None,
            ),
            (
                f"AST-{div}-002",
                blk_1,
                "AT_WELD",
                "RH",
                112.80,
                "MONITORED",
                "PENDING_REVIEW",
                False,
                1,
                specs[1].id if len(specs) > 1 else None,
            ),
            (
                f"AST-{div}-003",
                blk_2,
                "FB_WELD",
                "BOTH",
                128.40,
                "SCHEDULED_REPLACEMENT",
                "ENGINEER_VERIFIED",
                True,
                2,
                specs[2].id if len(specs) > 2 else None,
            ),
        ]
        for (
            acode,
            loc,
            aclass,
            side,
            ch,
            lstatus,
            vstatus,
            restr,
            clr,
            spec_id,
        ) in asset_defs:
            existing_asset = db.execute(
                select(RailWeldAsset).where(RailWeldAsset.asset_code == acode)
            ).scalar_one_or_none()
            if existing_asset is not None:
                continue
            ast = RailWeldAsset(
                asset_code=acode,
                location_id=loc.id,
                division_scope=div,
                asset_class=aclass,
                rail_side=side,
                chainage_index=ch,
                profile_label="VIRTUAL-60KG-SIM",
                lifecycle_status=lstatus,
                verification_status=vstatus,
                is_restricted=restr,
                required_clearance=clr,
                linked_specimen_id=spec_id,
                notes="Fictional demonstration asset — not a real railway asset.",
                installed_at=base_date - timedelta(days=365),
                data_source_type="synthetic",
                created_by_user_id=user.id,
            )
            db.add(ast)
            db.flush()
            db.add(
                AssetMaintenanceEvent(
                    asset_id=ast.id,
                    division_scope=div,
                    event_type="PREVENTIVE_CHECK",
                    event_date=base_date,
                    summary="Synthetic baseline asset registration check (no real track work).",
                    recorded_by_user_id=user.id,
                    data_source_type="synthetic",
                )
            )
            created_assets += 1

    append_audit_event(
        db,
        action="assets.virtual_hierarchy_seeded",
        resource_type="track_location",
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "divisions": target_divs,
            "created_locations": created_locs,
            "created_assets": created_assets,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return SeedVirtualAssetsResponse(
        created_locations=created_locs,
        created_assets=created_assets,
        message=f"Seeded {created_locs} virtual locations and {created_assets} virtual assets.",
    )
