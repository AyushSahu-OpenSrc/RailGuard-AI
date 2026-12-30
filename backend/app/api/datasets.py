"""Phase 04 dataset management, provenance, quality, synthetic generator, and export APIs."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import KNOWN_DIVISION_CODES, Permission, Role
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    InspectionRun,
    MaintenanceRecord,
    ResearchSpecimen,
)
from app.models.security import User
from app.schemas.datasets import (
    DataQualitySummary,
    DatasetBatchResponse,
    DefectObservationResponse,
    GenerateSyntheticRequest,
    InspectionRunResponse,
    MaintenanceRecordResponse,
    SpecimenHistoryResponse,
    SpecimenResponse,
)
from app.services.audit import append_audit_event
from app.services.synthetic_generator import generate_synthetic_batch, render_observations_csv

router = APIRouter(prefix="/api/v1/datasets", tags=["datasets"])

ReadUserDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
GenUserDep = Annotated[User, Depends(require_permission(Permission.DATASETS_GENERATE))]
AdminUserDep = Annotated[User, Depends(require_permission(Permission.ADMIN_USERS_WRITE))]


def _authorized_divisions(user: User) -> set[str] | None:
    """Return allowed division set, or None when user is global security_admin ('*')."""
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _batch_visible_to_user(batch: DatasetBatch, allowed: set[str] | None) -> bool:
    if allowed is None:
        return True
    batch_divs = {d.strip().upper() for d in (batch.division_scopes or [])}
    return bool(batch_divs & allowed)


def _get_scoped_batch(db: DbDep, batch_id: str, user: User) -> tuple[DatasetBatch, set[str] | None]:
    batch = db.execute(select(DatasetBatch).where(DatasetBatch.id == batch_id)).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset batch not found."
        )
    allowed = _authorized_divisions(user)
    if not _batch_visible_to_user(batch, allowed):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access records in this dataset's division scope.",
        )
    return batch, allowed


@router.get("", response_model=list[DatasetBatchResponse])
def list_dataset_batches(user: ReadUserDep, db: DbDep) -> list[DatasetBatchResponse]:
    """List provenance-tagged dataset batches scoped to caller's ABAC divisions."""
    allowed = _authorized_divisions(user)
    rows = db.execute(select(DatasetBatch).order_by(DatasetBatch.created_at.desc())).scalars().all()
    visible = [b for b in rows if _batch_visible_to_user(b, allowed)]
    return [DatasetBatchResponse.model_validate(b, from_attributes=True) for b in visible]


@router.post(
    "/generate-synthetic",
    response_model=DatasetBatchResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_synthetic_dataset(
    payload: GenerateSyntheticRequest,
    request: Request,
    user: GenUserDep,
    db: DbDep,
) -> DatasetBatchResponse:
    """Generate a reproducible synthetic USFD fixture strictly inside caller's divisions."""
    requested_divs = sorted({d.strip().upper() for d in payload.division_scopes if d.strip()})
    unknown = [d for d in requested_divs if d not in KNOWN_DIVISION_CODES]
    if unknown:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown division code(s): {', '.join(unknown)}.",
        )

    allowed = _authorized_divisions(user)
    if allowed is not None:
        unauthorized = [d for d in requested_divs if d not in allowed]
        if unauthorized:
            append_audit_event(
                db,
                action="datasets.generate_denied_scope",
                resource_type="dataset_batch",
                decision="DENY",
                actor_user_id=user.id,
                actor_email=user.email,
                details={"unauthorized_divisions": unauthorized},
                ip_address=get_client_ip(request),
                request_id=get_request_id(request),
                commit=True,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Not authorized for division(s): {', '.join(unauthorized)}.",
            )

    batch = generate_synthetic_batch(
        db,
        name=payload.name,
        random_seed=payload.random_seed,
        division_scopes=requested_divs,
        specimen_count=payload.specimen_count,
        run_count=payload.run_count,
        missing_value_count=payload.missing_value_count,
        duplicate_record_count=payload.duplicate_record_count,
        created_by_user_id=user.id,
        experiment_tier=payload.experiment_tier,
        noise_scale=payload.noise_scale,
        inconsistency_rate=payload.inconsistency_rate,
    )
    append_audit_event(
        db,
        action="datasets.synthetic_generated",
        resource_type="dataset_batch",
        resource_id=batch.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "batch_code": batch.batch_code,
            "random_seed": batch.random_seed,
            "record_count": batch.record_count,
            "division_scopes": batch.division_scopes,
            "data_source_type": "synthetic",
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return DatasetBatchResponse.model_validate(batch, from_attributes=True)


@router.get("/{batch_id}", response_model=DatasetBatchResponse)
def get_dataset_batch(batch_id: str, user: ReadUserDep, db: DbDep) -> DatasetBatchResponse:
    """Return provenance and summary metadata for one authorized dataset batch."""
    batch, _ = _get_scoped_batch(db, batch_id, user)
    return DatasetBatchResponse.model_validate(batch, from_attributes=True)


@router.get("/{batch_id}/quality", response_model=DataQualitySummary)
def get_dataset_quality(batch_id: str, user: ReadUserDep, db: DbDep) -> DataQualitySummary:
    """Return structured data quality validation metrics for a dataset batch."""
    batch, _ = _get_scoped_batch(db, batch_id, user)
    summary: dict[str, Any] = dict(batch.quality_summary_json or {})
    return DataQualitySummary(**summary)


@router.get("/{batch_id}/runs", response_model=list[InspectionRunResponse])
def list_batch_runs(batch_id: str, user: ReadUserDep, db: DbDep) -> list[InspectionRunResponse]:
    """List scoped successive USFD inspection runs in a dataset batch."""
    batch, allowed = _get_scoped_batch(db, batch_id, user)
    stmt = select(InspectionRun).where(InspectionRun.dataset_batch_id == batch.id)
    if allowed is not None:
        stmt = stmt.where(InspectionRun.division_scope.in_(allowed))
    rows = (
        db.execute(stmt.order_by(InspectionRun.division_scope, InspectionRun.run_sequence))
        .scalars()
        .all()
    )
    return [InspectionRunResponse.model_validate(r, from_attributes=True) for r in rows]


@router.get("/{batch_id}/specimens", response_model=list[SpecimenResponse])
def list_batch_specimens(batch_id: str, user: ReadUserDep, db: DbDep) -> list[SpecimenResponse]:
    """List scoped virtual research specimens in a dataset batch."""
    batch, allowed = _get_scoped_batch(db, batch_id, user)
    stmt = select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id)
    if allowed is not None:
        stmt = stmt.where(ResearchSpecimen.division_scope.in_(allowed))
    rows = db.execute(stmt.order_by(ResearchSpecimen.specimen_code)).scalars().all()
    return [SpecimenResponse.model_validate(s, from_attributes=True) for s in rows]


@router.get("/{batch_id}/observations", response_model=list[DefectObservationResponse])
def list_batch_observations(
    batch_id: str,
    user: ReadUserDep,
    db: DbDep,
    division: str | None = Query(default=None, max_length=12),
    defect_family: str | None = Query(default=None, max_length=36),
    severity_label: str | None = Query(default=None, max_length=24),
    issue_filter: Literal["all", "missing", "duplicate", "complete"] = Query(default="all"),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> list[DefectObservationResponse]:
    """List filtered, ABAC-scoped defect observations with run and specimen labels."""
    batch, allowed = _get_scoped_batch(db, batch_id, user)
    stmt = select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id)
    if allowed is not None:
        stmt = stmt.where(DefectObservation.division_scope.in_(allowed))
    if division:
        stmt = stmt.where(DefectObservation.division_scope == division.strip().upper())
    if defect_family:
        stmt = stmt.where(DefectObservation.defect_family == defect_family.strip().upper())
    if severity_label:
        stmt = stmt.where(DefectObservation.severity_label == severity_label.strip().upper())
    if issue_filter == "missing":
        stmt = stmt.where(DefectObservation.has_missing_data_flag.is_(True))
    elif issue_filter == "duplicate":
        stmt = stmt.where(DefectObservation.is_duplicate_flag.is_(True))
    elif issue_filter == "complete":
        stmt = stmt.where(
            DefectObservation.has_missing_data_flag.is_(False),
            DefectObservation.is_duplicate_flag.is_(False),
        )

    rows = (
        db.execute(stmt.order_by(DefectObservation.obs_code).offset(offset).limit(limit))
        .scalars()
        .all()
    )
    specimens = {
        s.id: s.specimen_code
        for s in db.execute(
            select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id)
        )
        .scalars()
        .all()
    }
    runs = {
        r.id: (r.run_code, r.run_sequence)
        for r in db.execute(select(InspectionRun).where(InspectionRun.dataset_batch_id == batch.id))
        .scalars()
        .all()
    }
    result: list[DefectObservationResponse] = []
    for o in rows:
        run_info = runs.get(o.inspection_run_id)
        result.append(
            DefectObservationResponse(
                id=o.id,
                obs_code=o.obs_code,
                inspection_run_id=o.inspection_run_id,
                run_code=run_info[0] if run_info else None,
                run_sequence=run_info[1] if run_info else None,
                specimen_id=o.specimen_id,
                specimen_code=specimens.get(o.specimen_id) if o.specimen_id else None,
                track_defect_uid=o.track_defect_uid,
                division_scope=o.division_scope,
                chainage_index=o.chainage_index,
                zone_label=o.zone_label,
                defect_family=o.defect_family,
                severity_label=o.severity_label,
                size_index=o.size_index,
                amplitude_index=o.amplitude_index,
                is_duplicate_flag=o.is_duplicate_flag,
                has_missing_data_flag=o.has_missing_data_flag,
                raw_payload_hash=o.raw_payload_hash,
                data_source_type=o.data_source_type,
            )
        )
    return result


@router.get("/specimens/{specimen_id}/history", response_model=SpecimenHistoryResponse)
def get_specimen_history(
    specimen_id: str,
    user: ReadUserDep,
    db: DbDep,
) -> SpecimenHistoryResponse:
    """Return longitudinal inspection observations & maintenance history for one specimen."""
    specimen = db.execute(
        select(ResearchSpecimen).where(ResearchSpecimen.id == specimen_id)
    ).scalar_one_or_none()
    if specimen is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specimen not found.")
    allowed = _authorized_divisions(user)
    if allowed is not None and specimen.division_scope.upper() not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view this specimen's division.",
        )

    runs = {
        r.id: (r.run_code, r.run_sequence)
        for r in db.execute(
            select(InspectionRun).where(InspectionRun.dataset_batch_id == specimen.dataset_batch_id)
        )
        .scalars()
        .all()
    }
    obs_rows = (
        db.execute(
            select(DefectObservation)
            .where(DefectObservation.specimen_id == specimen.id)
            .order_by(DefectObservation.obs_code)
        )
        .scalars()
        .all()
    )
    maint_rows = (
        db.execute(
            select(MaintenanceRecord)
            .where(MaintenanceRecord.specimen_id == specimen.id)
            .order_by(MaintenanceRecord.action_date.desc())
        )
        .scalars()
        .all()
    )
    obs_out = [
        DefectObservationResponse(
            id=o.id,
            obs_code=o.obs_code,
            inspection_run_id=o.inspection_run_id,
            run_code=runs[o.inspection_run_id][0] if o.inspection_run_id in runs else None,
            run_sequence=runs[o.inspection_run_id][1] if o.inspection_run_id in runs else None,
            specimen_id=o.specimen_id,
            specimen_code=specimen.specimen_code,
            track_defect_uid=o.track_defect_uid,
            division_scope=o.division_scope,
            chainage_index=o.chainage_index,
            zone_label=o.zone_label,
            defect_family=o.defect_family,
            severity_label=o.severity_label,
            size_index=o.size_index,
            amplitude_index=o.amplitude_index,
            is_duplicate_flag=o.is_duplicate_flag,
            has_missing_data_flag=o.has_missing_data_flag,
            raw_payload_hash=o.raw_payload_hash,
            data_source_type=o.data_source_type,
        )
        for o in obs_rows
    ]
    return SpecimenHistoryResponse(
        specimen=SpecimenResponse.model_validate(specimen, from_attributes=True),
        observations=obs_out,
        maintenance_records=[
            MaintenanceRecordResponse.model_validate(m, from_attributes=True) for m in maint_rows
        ],
        disclaimer=SYNTHETIC_DISCLAIMER,
    )


@router.get("/{batch_id}/export")
def export_dataset_batch(
    batch_id: str,
    request: Request,
    user: ReadUserDep,
    db: DbDep,
    format: Literal["csv", "json"] = Query(default="csv"),
) -> Response:
    """Export ABAC-scoped synthetic research observations with provenance watermark."""
    batch, allowed = _get_scoped_batch(db, batch_id, user)
    stmt = select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id)
    if allowed is not None:
        stmt = stmt.where(DefectObservation.division_scope.in_(allowed))
    observations = db.execute(stmt.order_by(DefectObservation.obs_code)).scalars().all()

    specimens = {
        s.id: s.specimen_code
        for s in db.execute(
            select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id)
        )
        .scalars()
        .all()
    }
    runs = {
        r.id: r.run_code
        for r in db.execute(select(InspectionRun).where(InspectionRun.dataset_batch_id == batch.id))
        .scalars()
        .all()
    }

    append_audit_event(
        db,
        action="datasets.exported",
        resource_type="dataset_batch",
        resource_id=batch.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"format": format, "exported_rows": len(observations)},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )

    safe_code = "".join(ch for ch in batch.batch_code if ch.isalnum() or ch in ("-", "_"))
    if format == "csv":
        csv_body = render_observations_csv(batch, list(observations), specimens, runs)
        return Response(
            content=csv_body,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_code}_synthetic.csv"',
            },
        )

    payload = {
        "provenance": {
            "batch_code": batch.batch_code,
            "name": batch.name,
            "data_source_type": batch.data_source_type,
            "schema_version": batch.schema_version,
            "generator_version": batch.generator_version,
            "random_seed": batch.random_seed,
            "disclaimer": batch.disclaimer,
            "quality_summary": batch.quality_summary_json,
        },
        "observations": [
            {
                "obs_code": o.obs_code,
                "division_scope": o.division_scope,
                "run_code": runs.get(o.inspection_run_id),
                "specimen_code": specimens.get(o.specimen_id) if o.specimen_id else None,
                "track_defect_uid": o.track_defect_uid,
                "chainage_index": o.chainage_index,
                "zone_label": o.zone_label,
                "defect_family": o.defect_family,
                "severity_label": o.severity_label,
                "size_index": o.size_index,
                "amplitude_index": o.amplitude_index,
                "has_missing_data_flag": o.has_missing_data_flag,
                "is_duplicate_flag": o.is_duplicate_flag,
                "data_source_type": o.data_source_type,
            }
            for o in observations
        ],
    }
    return Response(
        content=response_json(payload),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_code}_synthetic.json"',
        },
    )


def response_json(payload: dict[str, Any]) -> str:
    import json

    return json.dumps(payload, indent=2)


@router.delete("/{batch_id}", status_code=status.HTTP_200_OK)
def delete_dataset_batch(
    batch_id: str,
    request: Request,
    admin: AdminUserDep,
    db: DbDep,
) -> dict[str, str]:
    """Delete a synthetic/dev dataset batch (restricted to security_admin, audited)."""
    batch = db.execute(select(DatasetBatch).where(DatasetBatch.id == batch_id)).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset batch not found."
        )
    code = batch.batch_code
    db.delete(batch)
    append_audit_event(
        db,
        action="datasets.batch_deleted",
        resource_type="dataset_batch",
        resource_id=batch_id,
        decision="ALLOW",
        actor_user_id=admin.id,
        actor_email=admin.email,
        details={"batch_code": code},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return {"status": "ok", "message": f"Deleted batch {code}."}
