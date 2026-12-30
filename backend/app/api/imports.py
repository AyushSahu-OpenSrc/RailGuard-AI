"""Phase 06 Secure USFD Import, Validation, Manual Entry & Historical Comparison APIs."""

import hashlib
import uuid
from collections import defaultdict
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import KNOWN_DIVISION_CODES, Permission, Role
from app.models.imports import ImportJob, ImportRowError
from app.models.research import DefectObservation, InspectionRun, ResearchSpecimen
from app.models.security import User
from app.schemas.datasets import DatasetBatchResponse
from app.schemas.imports import (
    CommitImportRequest,
    HistoricalComparisonGroup,
    ImportJobDetailResponse,
    ImportJobSummaryResponse,
    ImportRowErrorResponse,
    ManualObservationEntryRequest,
    ValidateMappingRequest,
)
from app.services.audit import append_audit_event
from app.services.import_pipeline import (
    CANONICAL_FIELDS,
    MAX_UPLOAD_BYTES,
    ImportParseError,
    auto_detect_field_mapping,
    commit_import_atomically,
    detect_file_format,
    parse_upload_bytes,
    persist_job_issues,
    render_error_report_csv,
    sanitize_filename,
    validate_import_rows,
)

router = APIRouter(prefix="/api/v1/imports", tags=["imports"])

ReadImportsDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
WriteImportsDep = Annotated[User, Depends(require_permission(Permission.DATASETS_GENERATE))]


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _load_scoped_job(db: DbDep, job_id: str, user: User) -> tuple[ImportJob, set[str] | None]:
    job = db.execute(select(ImportJob).where(ImportJob.id == job_id)).scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import job not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and job.division_scope not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this import job's division scope.",
        )
    return job, allowed


def _to_detail(db: DbDep, job: ImportJob) -> ImportJobDetailResponse:
    err_rows = (
        db.execute(
            select(ImportRowError)
            .where(ImportRowError.import_job_id == job.id)
            .order_by(ImportRowError.row_number, ImportRowError.id)
        )
        .scalars()
        .all()
    )
    return ImportJobDetailResponse(
        id=job.id,
        job_code=job.job_code,
        dataset_batch_id=job.dataset_batch_id,
        filename=job.filename,
        file_format=job.file_format,
        file_size_bytes=job.file_size_bytes,
        file_sha256=job.file_sha256,
        status=job.status,
        division_scope=job.division_scope,
        data_source_type=job.data_source_type,
        total_rows=job.total_rows,
        valid_rows=job.valid_rows,
        error_rows=job.error_rows,
        warning_rows=job.warning_rows,
        duplicate_rows=job.duplicate_rows,
        missing_rows=job.missing_rows,
        created_at=job.created_at,
        committed_at=job.committed_at,
        source_columns_json=list(job.source_columns_json or []),
        field_mapping_json=dict(job.field_mapping_json or {}),
        sample_rows=list((job.raw_rows_json or [])[:15]),
        validation_report_json=dict(job.validation_report_json or {}),
        canonical_fields=list(CANONICAL_FIELDS),
        errors=[ImportRowErrorResponse.model_validate(e, from_attributes=True) for e in err_rows],
    )


@router.get("/sample-csv")
def download_sample_csv(_user: ReadImportsDep) -> Response:
    """Provide a clean dimensionless synthetic CSV template for import testing."""
    csv_text = (
        "obs_code,division_scope,run_code,run_sequence,run_date,specimen_code,"
        "chainage_index,zone_label,defect_family,severity_label,size_index,"
        "amplitude_index,unit_system,data_source_type\n"
        "CSV-SAMPLE-001,NR,RUN-CSV-01,1,2025-01-10,VR-CSV-NR-01,105.2,HEAD,"
        "TRANSVERSE_SIM,OBS_DEMO,21.5,38.4,dimensionless,synthetic\n"
        "CSV-SAMPLE-002,NR,RUN-CSV-02,2,2025-04-12,VR-CSV-NR-01,105.4,HEAD,"
        "TRANSVERSE_SIM,OBS_DEMO,29.8,44.1,dimensionless,synthetic\n"
        "CSV-SAMPLE-003,NR,RUN-CSV-03,3,2025-07-15,VR-CSV-NR-01,105.3,HEAD,"
        "TRANSVERSE_SIM,REM_DEMO,,51.0,dimensionless,synthetic\n"
    )
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="railguard_sample_synthetic.csv"'},
    )


@router.post(
    "/preview", response_model=ImportJobDetailResponse, status_code=status.HTTP_201_CREATED
)
async def preview_import_upload(
    request: Request,
    user: WriteImportsDep,
    db: DbDep,
    file: UploadFile = File(...),  # noqa: B008
    division_scope: str = "NR",
) -> ImportJobDetailResponse:
    """Securely parse, preview, auto-map, and validate CSV/XLSX/JSON without mutating datasets."""
    norm_div = division_scope.strip().upper()
    if norm_div not in KNOWN_DIVISION_CODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown division code '{norm_div}'.",
        )
    allowed = _allowed_divisions(user)
    if allowed is not None and norm_div not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You are not authorized to import data into division '{norm_div}'.",
        )

    safe_name = sanitize_filename(file.filename or "upload")
    try:
        file_format = detect_file_format(safe_name)
    except ImportParseError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds maximum allowed size of 2 MB.",
        )

    try:
        columns, rows = parse_upload_bytes(content, file_format)
    except ImportParseError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    mapping = auto_detect_field_mapping(columns)
    issues, summary, _ = validate_import_rows(
        db,
        raw_rows=rows,
        source_columns=columns,
        field_mapping=mapping,
        allowed_divisions=allowed,
    )

    job = ImportJob(
        job_code=f"IMPJOB-{uuid.uuid4().hex[:8].upper()}",
        filename=safe_name,
        file_format=file_format,
        file_size_bytes=len(content),
        file_sha256=hashlib.sha256(content).hexdigest(),
        status="PREVIEWED" if summary["error_count"] == 0 else "REJECTED",
        division_scope=norm_div,
        data_source_type="synthetic",
        total_rows=summary["total_rows"],
        valid_rows=summary["valid_rows"],
        error_rows=summary["error_rows"],
        warning_rows=summary["warning_rows"],
        duplicate_rows=summary["duplicate_rows"],
        missing_rows=summary["missing_rows"],
        source_columns_json=columns,
        field_mapping_json=mapping,
        raw_rows_json=rows,
        validation_report_json=summary,
        created_by_user_id=user.id,
    )
    db.add(job)
    db.flush()
    persist_job_issues(db, job, issues)
    append_audit_event(
        db,
        action="imports.preview_uploaded",
        resource_type="import_job",
        resource_id=job.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "job_code": job.job_code,
            "filename": safe_name,
            "format": file_format,
            "total_rows": summary["total_rows"],
            "error_count": summary["error_count"],
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _to_detail(db, job)


@router.post("/{job_id}/validate", response_model=ImportJobDetailResponse)
def revalidate_import_job(
    job_id: str,
    payload: ValidateMappingRequest,
    user: WriteImportsDep,
    db: DbDep,
) -> ImportJobDetailResponse:
    """Re-run schema and quality validation with updated user field mapping."""
    job, allowed = _load_scoped_job(db, job_id, user)
    if job.status == "COMMITTED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Committed import jobs cannot be modified.",
        )

    cleaned_mapping = {
        k: v for k, v in payload.field_mapping.items() if k in CANONICAL_FIELDS and v
    }
    issues, summary, _ = validate_import_rows(
        db,
        raw_rows=list(job.raw_rows_json or []),
        source_columns=list(job.source_columns_json or []),
        field_mapping=cleaned_mapping,
        allowed_divisions=allowed,
    )
    job.field_mapping_json = cleaned_mapping
    job.total_rows = summary["total_rows"]
    job.valid_rows = summary["valid_rows"]
    job.error_rows = summary["error_rows"]
    job.warning_rows = summary["warning_rows"]
    job.duplicate_rows = summary["duplicate_rows"]
    job.missing_rows = summary["missing_rows"]
    job.validation_report_json = summary
    job.status = "VALIDATED" if summary["error_count"] == 0 else "REJECTED"
    persist_job_issues(db, job, issues)
    db.commit()
    return _to_detail(db, job)


@router.post("/{job_id}/commit", response_model=DatasetBatchResponse)
def commit_import_job(
    job_id: str,
    payload: CommitImportRequest,
    request: Request,
    user: WriteImportsDep,
    db: DbDep,
) -> DatasetBatchResponse:
    """Atomically commit a validated import job; rolls back completely on any failure."""
    job, allowed = _load_scoped_job(db, job_id, user)
    if job.status == "COMMITTED":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This import job has already been committed.",
        )

    issues, summary, normalized = validate_import_rows(
        db,
        raw_rows=list(job.raw_rows_json or []),
        source_columns=list(job.source_columns_json or []),
        field_mapping=dict(job.field_mapping_json or {}),
        allowed_divisions=allowed,
    )
    persist_job_issues(db, job, issues)
    if summary["error_count"] > 0 or not normalized:
        job.status = "REJECTED"
        job.validation_report_json = summary
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Import contains blocking validation errors. Fix mapping or source file first.",
        )
    if not payload.allow_warnings and summary["warning_rows"] > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Import contains warnings and allow_warnings is disabled.",
        )

    try:
        batch = commit_import_atomically(
            db,
            job=job,
            batch_name=payload.batch_name,
            normalized_rows=normalized,
            user_id=user.id,
        )
    except ImportParseError as exc:
        append_audit_event(
            db,
            action="imports.commit_rolled_back",
            resource_type="import_job",
            resource_id=job.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            details={"reason": str(exc)},
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Import failed and all changes were rolled back.",
        ) from exc

    append_audit_event(
        db,
        action="imports.committed",
        resource_type="dataset_batch",
        resource_id=batch.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "job_code": job.job_code,
            "batch_code": batch.batch_code,
            "record_count": batch.record_count,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return DatasetBatchResponse.model_validate(batch, from_attributes=True)


@router.post(
    "/manual-entry",
    response_model=DatasetBatchResponse,
    status_code=status.HTTP_201_CREATED,
)
def manual_observation_entry(
    payload: ManualObservationEntryRequest,
    request: Request,
    user: WriteImportsDep,
    db: DbDep,
) -> DatasetBatchResponse:
    """Validate and commit a single manual synthetic research entry via the import pipeline."""
    norm_div = payload.division_scope.strip().upper()
    allowed = _allowed_divisions(user)
    if allowed is not None and norm_div not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You are not authorized to enter records for division '{norm_div}'.",
        )

    row: dict[str, Any] = {
        "obs_code": payload.obs_code,
        "division_scope": norm_div,
        "run_code": payload.run_code,
        "run_sequence": payload.run_sequence,
        "run_date": payload.run_date,
        "specimen_code": payload.specimen_code,
        "chainage_index": payload.chainage_index,
        "zone_label": payload.zone_label,
        "defect_family": payload.defect_family,
        "severity_label": payload.severity_label,
        "size_index": payload.size_index,
        "amplitude_index": payload.amplitude_index,
        "unit_system": payload.unit_system,
        "data_source_type": "synthetic",
    }
    cols = list(row.keys())
    mapping = {k: k for k in cols}
    issues, summary, normalized = validate_import_rows(
        db,
        raw_rows=[row],
        source_columns=cols,
        field_mapping=mapping,
        allowed_divisions=allowed,
    )
    if summary["error_count"] > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="; ".join(i["message"] for i in issues if i["severity"] == "ERROR"),
        )

    job = ImportJob(
        job_code=f"MAN-{uuid.uuid4().hex[:8].upper()}",
        filename="manual_entry.json",
        file_format="manual",
        file_size_bytes=len(str(row).encode("utf-8")),
        file_sha256=hashlib.sha256(str(row).encode("utf-8")).hexdigest(),
        status="VALIDATED",
        division_scope=norm_div,
        data_source_type="synthetic",
        total_rows=1,
        valid_rows=1,
        error_rows=0,
        warning_rows=summary["warning_rows"],
        duplicate_rows=summary["duplicate_rows"],
        missing_rows=summary["missing_rows"],
        source_columns_json=cols,
        field_mapping_json=mapping,
        raw_rows_json=[row],
        validation_report_json=summary,
        created_by_user_id=user.id,
    )
    db.add(job)
    db.flush()
    persist_job_issues(db, job, issues)
    batch = commit_import_atomically(
        db,
        job=job,
        batch_name=payload.batch_name,
        normalized_rows=normalized,
        user_id=user.id,
    )
    append_audit_event(
        db,
        action="imports.manual_entry",
        resource_type="dataset_batch",
        resource_id=batch.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"obs_code": payload.obs_code, "division_scope": norm_div},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return DatasetBatchResponse.model_validate(batch, from_attributes=True)


@router.get("/jobs", response_model=list[ImportJobSummaryResponse])
def list_import_jobs(user: ReadImportsDep, db: DbDep) -> list[ImportJobSummaryResponse]:
    """List import job history scoped to caller's authorized divisions."""
    allowed = _allowed_divisions(user)
    rows = db.execute(select(ImportJob).order_by(ImportJob.created_at.desc())).scalars().all()
    visible = [j for j in rows if allowed is None or j.division_scope in allowed]
    return [ImportJobSummaryResponse.model_validate(j, from_attributes=True) for j in visible]


@router.get("/jobs/{job_id}", response_model=ImportJobDetailResponse)
def get_import_job_detail(
    job_id: str,
    user: ReadImportsDep,
    db: DbDep,
) -> ImportJobDetailResponse:
    """Return full import preview, mapping, quality summary, and row-level errors."""
    job, _ = _load_scoped_job(db, job_id, user)
    return _to_detail(db, job)


@router.get("/jobs/{job_id}/error-report")
def download_error_report(job_id: str, user: ReadImportsDep, db: DbDep) -> Response:
    """Download formula-injection-safe CSV validation error report for an import job."""
    job, _ = _load_scoped_job(db, job_id, user)
    err_rows = (
        db.execute(
            select(ImportRowError)
            .where(ImportRowError.import_job_id == job.id)
            .order_by(ImportRowError.row_number, ImportRowError.id)
        )
        .scalars()
        .all()
    )
    csv_body = render_error_report_csv(list(err_rows))
    return Response(
        content=csv_body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{job.job_code}_validation_report.csv"'
        },
    )


@router.get("/historical-summary", response_model=list[HistoricalComparisonGroup])
def get_historical_comparison_foundation(
    user: ReadImportsDep,
    db: DbDep,
) -> list[HistoricalComparisonGroup]:
    """Organize successive observations per virtual asset/specimen to prepare Phase 07."""
    allowed = _allowed_divisions(user)
    stmt = select(DefectObservation)
    if allowed is not None:
        stmt = stmt.where(DefectObservation.division_scope.in_(allowed))
    observations = db.execute(stmt.order_by(DefectObservation.obs_code)).scalars().all()
    runs = {r.id: r for r in db.execute(select(InspectionRun)).scalars().all()}
    specimens = {
        s.id: s.specimen_code for s in db.execute(select(ResearchSpecimen)).scalars().all()
    }

    grouped: dict[str, list[DefectObservation]] = defaultdict(list)
    for o in observations:
        key = specimens.get(o.specimen_id) if o.specimen_id else (o.track_defect_uid or "UNLINKED")
        grouped[key or "UNLINKED"].append(o)

    results: list[HistoricalComparisonGroup] = []
    for key, obs_list in sorted(grouped.items()):
        obs_sorted = sorted(
            obs_list,
            key=lambda x: (
                runs[x.inspection_run_id].run_sequence if x.inspection_run_id in runs else 0,
                x.obs_code,
            ),
        )
        seqs = [
            runs[o.inspection_run_id].run_sequence
            for o in obs_sorted
            if o.inspection_run_id in runs
        ]
        inversions = 0
        prev_date = None
        for o in obs_sorted:
            run = runs.get(o.inspection_run_id)
            if run:
                if prev_date is not None and run.run_date < prev_date:
                    inversions += 1
                prev_date = run.run_date

        missing = sum(1 for o in obs_sorted if o.has_missing_data_flag)
        dups = sum(1 for o in obs_sorted if o.is_duplicate_flag)
        spec_code = specimens.get(obs_sorted[0].specimen_id) if obs_sorted[0].specimen_id else None

        if spec_code is None:
            status_label = "UNLINKED_ASSET"
        elif inversions > 0:
            status_label = "TIMESTAMP_INVERSION"
        elif len(set(seqs)) < 2:
            status_label = "MISSING_GAPS"
        elif missing > 0 or dups > 0:
            status_label = "NEEDS_QA_REVIEW"
        else:
            status_label = "READY_FOR_PHASE_07"

        results.append(
            HistoricalComparisonGroup(
                tracking_key=key,
                specimen_code=spec_code,
                division_scope=obs_sorted[0].division_scope,
                observation_count=len(obs_sorted),
                run_sequences=sorted(set(seqs)),
                missing_value_count=missing,
                duplicate_count=dups,
                timestamp_inversions=inversions,
                readiness_status=status_label,  # type: ignore[arg-type]
                data_source_type=obs_sorted[0].data_source_type,
                observations_preview=[
                    {
                        "obs_code": o.obs_code,
                        "run_sequence": runs[o.inspection_run_id].run_sequence
                        if o.inspection_run_id in runs
                        else None,
                        "size_index": o.size_index,
                        "amplitude_index": o.amplitude_index,
                        "severity_label": o.severity_label,
                    }
                    for o in obs_sorted[:8]
                ],
            )
        )
    return results
