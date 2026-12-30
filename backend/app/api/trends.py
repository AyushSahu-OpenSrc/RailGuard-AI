"""Phase 08 Defect Growth Trend Analysis, Change Detection & Cohort APIs."""

import csv
import io
import json
import uuid
from dataclasses import asdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from railguard_ml.trends import LongitudinalPoint, analyze_batch_trends
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import Permission, Role
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    HumanReviewRecord,
    InspectionRun,
    ResearchSpecimen,
)
from app.models.security import User
from app.models.trends import TrendAnalysisRun, TrendTrackResult
from app.schemas.trends import (
    ChangeEventResponse,
    CohortSummaryResponse,
    FlagTrackReviewRequest,
    RunTrendAnalysisRequest,
    TransitionMatrixResponse,
    TrendPointResponse,
    TrendRunDetailResponse,
    TrendRunSummaryResponse,
    TrendTrackResultResponse,
)
from app.services.audit import append_audit_event
from app.services.synthetic_generator import sanitize_csv_cell

router = APIRouter(prefix="/api/v1/trends", tags=["trends"])

ReadTrendDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
ReviewTrendDep = Annotated[User, Depends(require_permission(Permission.REVIEW_WRITE))]


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _check_run_access(user: User, run: TrendAnalysisRun) -> None:
    allowed = _allowed_divisions(user)
    if allowed is None:
        return
    if run.division_scope == "ALL":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-division trend runs require full administrative division scope.",
        )
    if run.division_scope not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access trend analyses in this division scope.",
        )


def _to_summary(run: TrendAnalysisRun, batch_code: str | None = None) -> TrendRunSummaryResponse:
    return TrendRunSummaryResponse(
        id=run.id,
        analysis_code=run.analysis_code,
        dataset_batch_id=run.dataset_batch_id,
        batch_code=batch_code,
        division_scope=run.division_scope,
        grouping_mode=run.grouping_mode,
        noise_floor=run.noise_floor,
        significance_alpha=run.significance_alpha,
        change_threshold=run.change_threshold,
        summary_json=dict(run.summary_json or {}),
        data_source_type=run.data_source_type,
        created_at=run.created_at,
    )


def _to_track_response(tr: TrendTrackResult) -> TrendTrackResultResponse:
    return TrendTrackResultResponse(
        id=tr.id,
        track_key=tr.track_key,
        specimen_id=tr.specimen_id,
        specimen_code=tr.specimen_code,
        latest_obs_id=tr.latest_obs_id,
        specimen_type=tr.specimen_type,
        division_scope=tr.division_scope,
        zone_label=tr.zone_label,
        defect_family=tr.defect_family,
        usable_points=tr.usable_points,
        excluded_duplicates=tr.excluded_duplicates,
        excluded_missing=tr.excluded_missing,
        latest_size_index=tr.latest_size_index,
        latest_severity=tr.latest_severity,
        total_size_change=tr.total_size_change,
        ols_slope_per_run=tr.ols_slope_per_run,
        ols_intercept=tr.ols_intercept,
        ols_r_squared=tr.ols_r_squared,
        theil_sen_slope_per_run=tr.theil_sen_slope_per_run,
        slope_per_exposure=tr.slope_per_exposure,
        slope_per_90d=tr.slope_per_90d,
        residual_std=tr.residual_std,
        mk_s_stat=tr.mk_s_stat,
        mk_z_score=tr.mk_z_score,
        mk_p_value=tr.mk_p_value,
        trend_classification=tr.trend_classification,
        change_detected=tr.change_detected,
        change_event_count=tr.change_event_count,
        max_severity_escalated=tr.max_severity_escalated,
        points=[TrendPointResponse(**p) for p in (tr.points_json or [])],
        change_events=[ChangeEventResponse(**e) for e in (tr.change_events_json or [])],
        explanation_text=tr.explanation_text,
        flagged_review_id=tr.flagged_review_id,
    )


def _build_detail(
    db: DbDep,
    run: TrendAnalysisRun,
    *,
    classification: str | None = None,
    change_only: bool = False,
    search: str | None = None,
) -> TrendRunDetailResponse:
    batch = db.execute(
        select(DatasetBatch).where(DatasetBatch.id == run.dataset_batch_id)
    ).scalar_one_or_none()

    stmt = select(TrendTrackResult).where(TrendTrackResult.trend_run_id == run.id)
    if classification:
        stmt = stmt.where(TrendTrackResult.trend_classification == classification)
    if change_only:
        stmt = stmt.where(TrendTrackResult.change_detected.is_(True))
    stmt = stmt.order_by(
        TrendTrackResult.change_detected.desc(),
        TrendTrackResult.theil_sen_slope_per_run.desc(),
        TrendTrackResult.track_key,
    )
    tracks = db.execute(stmt).scalars().all()
    if search:
        q = search.strip().lower()
        tracks = [
            t
            for t in tracks
            if q in t.track_key.lower()
            or q in (t.specimen_code or "").lower()
            or q in t.defect_family.lower()
            or q in t.zone_label.lower()
        ]

    tm = dict(run.transition_matrix_json or {})
    return TrendRunDetailResponse(
        **_to_summary(run, batch_code=batch.batch_code if batch else None).model_dump(),
        transition_matrix=TransitionMatrixResponse(
            labels=tm.get("labels", []),
            counts=tm.get("counts", {}),
            probabilities=tm.get("probabilities", {}),
            total_transitions=int(tm.get("total_transitions", 0)),
            escalation_count=int(tm.get("escalation_count", 0)),
            deescalation_count=int(tm.get("deescalation_count", 0)),
            unchanged_count=int(tm.get("unchanged_count", 0)),
        ),
        cohorts=[CohortSummaryResponse(**c) for c in (run.cohorts_json or [])],
        tracks=[_to_track_response(t) for t in tracks],
        disclaimer=SYNTHETIC_DISCLAIMER,
    )


@router.post("/run", response_model=TrendRunDetailResponse, status_code=status.HTTP_201_CREATED)
def run_trend_analysis(
    payload: RunTrendAnalysisRequest,
    request: Request,
    user: ReadTrendDep,
    db: DbDep,
) -> TrendRunDetailResponse:
    """Execute longitudinal defect growth trend and change-point detection on a batch."""
    batch = db.execute(
        select(DatasetBatch).where(DatasetBatch.id == payload.dataset_batch_id)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset batch not found.",
        )

    allowed = _allowed_divisions(user)
    requested_div = payload.division_scope.strip().upper() if payload.division_scope else None
    if requested_div == "ALL":
        requested_div = None

    if allowed is not None:
        if requested_div is not None and requested_div not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to analyze this division scope.",
            )
        batch_divs = {d.upper() for d in (batch.division_scopes or [])}
        accessible_divs = sorted(batch_divs & allowed)
        if not accessible_divs:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have division scope access to this dataset batch.",
            )
        if requested_div is None:
            requested_div = accessible_divs[0] if len(accessible_divs) == 1 else None
            scope_label = "SCOPED" if requested_div is None else requested_div
        else:
            scope_label = requested_div
        effective_divs: set[str] | None = {requested_div} if requested_div else set(accessible_divs)
    else:
        scope_label = requested_div or "ALL"
        effective_divs = {requested_div} if requested_div else None

    obs_stmt = select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id)
    if effective_divs is not None:
        obs_stmt = obs_stmt.where(DefectObservation.division_scope.in_(effective_divs))
    observations = db.execute(obs_stmt).scalars().all()
    if not observations:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No observations found for the selected batch and division scope.",
        )

    runs_map = {
        r.id: r
        for r in db.execute(select(InspectionRun).where(InspectionRun.dataset_batch_id == batch.id))
        .scalars()
        .all()
    }
    specs_map = {
        s.id: s
        for s in db.execute(
            select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id)
        )
        .scalars()
        .all()
    }

    long_points: list[LongitudinalPoint] = []
    for o in observations:
        run_obj = runs_map.get(o.inspection_run_id)
        if run_obj is None:
            continue
        spec_obj = specs_map.get(o.specimen_id) if o.specimen_id else None
        if payload.grouping_mode == "TRACK_DEFECT_UID":
            key = o.track_defect_uid or (spec_obj.specimen_code if spec_obj else o.obs_code)
        else:
            key = spec_obj.specimen_code if spec_obj else (o.track_defect_uid or o.obs_code)

        long_points.append(
            LongitudinalPoint(
                obs_id=o.id,
                obs_code=o.obs_code,
                track_key=key,
                specimen_id=o.specimen_id,
                specimen_code=spec_obj.specimen_code if spec_obj else None,
                specimen_type=spec_obj.specimen_type if spec_obj else "UNLINKED_VIRTUAL",
                division_scope=o.division_scope,
                zone_label=o.zone_label,
                defect_family=o.defect_family,
                severity_label=o.severity_label,
                run_sequence=run_obj.run_sequence,
                run_date=run_obj.run_date,
                exposure_index=run_obj.exposure_index,
                size_index=o.size_index,
                amplitude_index=o.amplitude_index,
                is_duplicate_flag=o.is_duplicate_flag,
                has_missing_data_flag=o.has_missing_data_flag,
            )
        )

    analysis = analyze_batch_trends(
        long_points,
        noise_floor=payload.noise_floor,
        significance_alpha=payload.significance_alpha,
        change_threshold=payload.change_threshold,
    )

    code = f"TRD-{uuid.uuid4().hex[:8].upper()}"
    trend_run = TrendAnalysisRun(
        analysis_code=code,
        dataset_batch_id=batch.id,
        division_scope=scope_label,
        grouping_mode=payload.grouping_mode,
        noise_floor=payload.noise_floor,
        significance_alpha=payload.significance_alpha,
        change_threshold=payload.change_threshold,
        summary_json=dict(analysis.summary),
        transition_matrix_json=asdict(analysis.transition_matrix),
        cohorts_json=[asdict(c) for c in analysis.cohorts],
        data_source_type=batch.data_source_type,
        created_by_user_id=user.id,
    )
    db.add(trend_run)
    db.flush()

    for tr in analysis.track_results:
        db.add(
            TrendTrackResult(
                trend_run_id=trend_run.id,
                track_key=tr.track_key,
                specimen_id=tr.specimen_id,
                specimen_code=tr.specimen_code,
                latest_obs_id=tr.latest_obs_id,
                specimen_type=tr.specimen_type,
                division_scope=tr.division_scope,
                zone_label=tr.zone_label,
                defect_family=tr.defect_family,
                usable_points=tr.usable_points,
                excluded_duplicates=tr.excluded_duplicates,
                excluded_missing=tr.excluded_missing,
                latest_size_index=tr.latest_size_index,
                latest_severity=tr.latest_severity,
                total_size_change=tr.total_size_change,
                ols_slope_per_run=tr.ols_slope_per_run,
                ols_intercept=tr.ols_intercept,
                ols_r_squared=tr.ols_r_squared,
                theil_sen_slope_per_run=tr.theil_sen_slope_per_run,
                slope_per_exposure=tr.slope_per_exposure,
                slope_per_90d=tr.slope_per_90d,
                residual_std=tr.residual_std,
                mk_s_stat=tr.mk_s_stat,
                mk_z_score=tr.mk_z_score,
                mk_p_value=tr.mk_p_value,
                trend_classification=tr.trend_classification,
                change_detected=tr.change_detected,
                change_event_count=len(tr.change_events),
                max_severity_escalated=tr.max_severity_escalated,
                points_json=[asdict(p) for p in tr.points],
                change_events_json=[asdict(e) for e in tr.change_events],
                explanation_text=tr.explanation_text,
            )
        )
    db.flush()

    append_audit_event(
        db,
        action="trends.run_created",
        resource_type="trend_analysis_run",
        resource_id=trend_run.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={
            "analysis_code": code,
            "batch_code": batch.batch_code,
            "division_scope": scope_label,
            "total_tracks": analysis.summary.get("total_tracks"),
            "change_event_tracks": analysis.summary.get("change_event_tracks"),
        },
        commit=True,
    )
    return _build_detail(db, trend_run)


@router.get("", response_model=list[TrendRunSummaryResponse])
def list_trend_runs(user: ReadTrendDep, db: DbDep) -> list[TrendRunSummaryResponse]:
    """List persisted Phase 08 trend analysis runs visible to the caller."""
    allowed = _allowed_divisions(user)
    rows = (
        db.execute(select(TrendAnalysisRun).order_by(TrendAnalysisRun.created_at.desc()).limit(50))
        .scalars()
        .all()
    )
    batch_codes = {b.id: b.batch_code for b in db.execute(select(DatasetBatch)).scalars().all()}
    visible: list[TrendRunSummaryResponse] = []
    for r in rows:
        if allowed is not None and r.division_scope not in allowed:
            continue
        visible.append(_to_summary(r, batch_code=batch_codes.get(r.dataset_batch_id)))
    return visible


@router.get("/{run_id}", response_model=TrendRunDetailResponse)
def get_trend_run(
    run_id: str,
    user: ReadTrendDep,
    db: DbDep,
    classification: str | None = Query(default=None),
    change_only: bool = Query(default=False),
    search: str | None = Query(default=None),
) -> TrendRunDetailResponse:
    """Retrieve a single trend analysis run with optional track filters."""
    run = db.execute(
        select(TrendAnalysisRun).where(TrendAnalysisRun.id == run_id)
    ).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trend run not found.")
    _check_run_access(user, run)
    return _build_detail(
        db,
        run,
        classification=classification,
        change_only=change_only,
        search=search,
    )


@router.post(
    "/{run_id}/tracks/{track_id}/flag-review",
    response_model=TrendTrackResultResponse,
)
def flag_track_for_human_review(
    run_id: str,
    track_id: str,
    payload: FlagTrackReviewRequest,
    request: Request,
    user: ReviewTrendDep,
    db: DbDep,
) -> TrendTrackResultResponse:
    """Create a human review record for a trend/change-point without mutating raw observations."""
    run = db.execute(
        select(TrendAnalysisRun).where(TrendAnalysisRun.id == run_id)
    ).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trend run not found.")
    _check_run_access(user, run)

    track = db.execute(
        select(TrendTrackResult).where(
            TrendTrackResult.id == track_id,
            TrendTrackResult.trend_run_id == run.id,
        )
    ).scalar_one_or_none()
    if track is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trend track result not found.",
        )
    if track.specimen_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot create a specimen review for an unlinked track.",
        )

    review = HumanReviewRecord(
        specimen_id=track.specimen_id,
        observation_id=track.latest_obs_id,
        division_scope=track.division_scope,
        review_status="PENDING_REVIEW",
        rationale=f"[Phase 08 {track.trend_classification}] {payload.rationale.strip()}",
        reviewer_user_id=user.id,
    )
    db.add(review)
    db.flush()
    track.flagged_review_id = review.id
    db.flush()

    append_audit_event(
        db,
        action="trends.track_flagged_for_review",
        resource_type="human_review_record",
        resource_id=review.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={
            "analysis_code": run.analysis_code,
            "track_key": track.track_key,
            "classification": track.trend_classification,
        },
        commit=True,
    )
    return _to_track_response(track)


@router.get("/{run_id}/export")
def export_trend_run(
    run_id: str,
    request: Request,
    user: ReadTrendDep,
    db: DbDep,
    fmt: Literal["csv", "json"] = Query(default="csv", alias="format"),
) -> Response:
    """Export trend results safely (CSV formula-neutralized or structured JSON)."""
    run = db.execute(
        select(TrendAnalysisRun).where(TrendAnalysisRun.id == run_id)
    ).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trend run not found.")
    _check_run_access(user, run)
    detail = _build_detail(db, run)

    append_audit_event(
        db,
        action="trends.exported",
        resource_type="trend_analysis_run",
        resource_id=run.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={"analysis_code": run.analysis_code, "format": fmt},
        commit=True,
    )

    if fmt == "json":
        content = json.dumps(detail.model_dump(mode="json"), indent=2)
        return Response(
            content=content,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{run.analysis_code}.json"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([f"# {SYNTHETIC_DISCLAIMER}"])
    writer.writerow(
        [
            "analysis_code",
            "track_key",
            "specimen_code",
            "division_scope",
            "defect_family",
            "zone_label",
            "usable_points",
            "excluded_duplicates",
            "excluded_missing",
            "trend_classification",
            "theil_sen_slope_per_run",
            "ols_slope_per_run",
            "ols_r_squared",
            "mk_p_value",
            "slope_per_exposure",
            "slope_per_90d",
            "latest_size_index",
            "latest_severity",
            "change_detected",
            "change_event_count",
            "max_severity_escalated",
            "explanation_text",
        ]
    )
    for t in detail.tracks:
        writer.writerow(
            [
                sanitize_csv_cell(v)
                for v in [
                    run.analysis_code,
                    t.track_key,
                    t.specimen_code,
                    t.division_scope,
                    t.defect_family,
                    t.zone_label,
                    t.usable_points,
                    t.excluded_duplicates,
                    t.excluded_missing,
                    t.trend_classification,
                    t.theil_sen_slope_per_run,
                    t.ols_slope_per_run,
                    t.ols_r_squared,
                    t.mk_p_value,
                    t.slope_per_exposure,
                    t.slope_per_90d,
                    t.latest_size_index,
                    t.latest_severity,
                    t.change_detected,
                    t.change_event_count,
                    t.max_severity_escalated,
                    t.explanation_text,
                ]
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{run.analysis_code}.csv"'},
    )
