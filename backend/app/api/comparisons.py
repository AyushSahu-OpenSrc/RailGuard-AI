"""Phase 07 Successive Inspection Comparison, Benchmark & Human Review APIs."""

import csv
import io
import json
import uuid
from dataclasses import asdict
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from railguard_ml.matching import (
    ObservationRecord,
    evaluate_against_synthetic_ground_truth,
    match_observations,
)
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import Permission, Role
from app.core.security import utc_now
from app.models.comparisons import ComparisonMatchItem, ComparisonRun
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DefectObservation,
    InspectionRun,
    ResearchSpecimen,
)
from app.models.security import User
from app.schemas.comparisons import (
    AlgorithmType,
    BenchmarkEntry,
    BenchmarkRequest,
    BenchmarkResponse,
    ComparisonDetailResponse,
    ComparisonItemResponse,
    ComparisonObsSnapshot,
    ComparisonSummaryResponse,
    ReviewMatchItemRequest,
    RunComparisonRequest,
)
from app.services.audit import append_audit_event
from app.services.synthetic_generator import sanitize_csv_cell

router = APIRouter(prefix="/api/v1/comparisons", tags=["comparisons"])

ReadCompDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
RunCompDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
ReviewCompDep = Annotated[User, Depends(require_permission(Permission.REVIEW_WRITE))]


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _load_run_pair(
    db: DbDep, baseline_run_id: str, target_run_id: str, user: User
) -> tuple[InspectionRun, InspectionRun]:
    if baseline_run_id == target_run_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Baseline and target inspection runs must be different.",
        )
    base_run = db.execute(
        select(InspectionRun).where(InspectionRun.id == baseline_run_id)
    ).scalar_one_or_none()
    tgt_run = db.execute(
        select(InspectionRun).where(InspectionRun.id == target_run_id)
    ).scalar_one_or_none()
    if base_run is None or tgt_run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or both inspection runs were not found.",
        )
    allowed = _allowed_divisions(user)
    if allowed is not None and (
        base_run.division_scope not in allowed or tgt_run.division_scope not in allowed
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to compare runs in this division scope.",
        )
    return base_run, tgt_run


def _fetch_obs_records(db: DbDep, run_id: str) -> list[ObservationRecord]:
    specimens = {
        s.id: s.specimen_code for s in db.execute(select(ResearchSpecimen)).scalars().all()
    }
    rows = (
        db.execute(
            select(DefectObservation)
            .where(DefectObservation.inspection_run_id == run_id)
            .order_by(DefectObservation.obs_code)
        )
        .scalars()
        .all()
    )
    return [
        ObservationRecord(
            obs_id=o.id,
            obs_code=o.obs_code,
            specimen_code=specimens.get(o.specimen_id) if o.specimen_id else None,
            track_defect_uid=o.track_defect_uid,
            chainage_index=o.chainage_index,
            zone_label=o.zone_label,
            defect_family=o.defect_family,
            severity_label=o.severity_label,
            size_index=o.size_index,
            amplitude_index=o.amplitude_index,
            is_duplicate_flag=o.is_duplicate_flag,
            has_missing_data_flag=o.has_missing_data_flag,
            data_source_type=o.data_source_type,
        )
        for o in rows
    ]


def _build_detail(db: DbDep, comp: ComparisonRun) -> ComparisonDetailResponse:
    runs = {
        r.id: r.run_code
        for r in db.execute(
            select(InspectionRun).where(
                InspectionRun.id.in_([comp.baseline_run_id, comp.target_run_id])
            )
        )
        .scalars()
        .all()
    }
    items = (
        db.execute(
            select(ComparisonMatchItem)
            .where(ComparisonMatchItem.comparison_run_id == comp.id)
            .order_by(ComparisonMatchItem.match_status, ComparisonMatchItem.confidence_score.desc())
        )
        .scalars()
        .all()
    )
    obs_ids = {
        oid for it in items for oid in (it.baseline_obs_id, it.target_obs_id) if oid is not None
    }
    obs_map: dict[str, DefectObservation] = {}
    spec_map: dict[str, str] = {}
    if obs_ids:
        for o in (
            db.execute(select(DefectObservation).where(DefectObservation.id.in_(obs_ids)))
            .scalars()
            .all()
        ):
            obs_map[o.id] = o
        spec_map = {
            s.id: s.specimen_code for s in db.execute(select(ResearchSpecimen)).scalars().all()
        }

    def snap(oid: str | None) -> ComparisonObsSnapshot | None:
        if not oid or oid not in obs_map:
            return None
        o = obs_map[oid]
        return ComparisonObsSnapshot(
            id=o.id,
            obs_code=o.obs_code,
            specimen_code=spec_map.get(o.specimen_id) if o.specimen_id else None,
            chainage_index=o.chainage_index,
            zone_label=o.zone_label,
            defect_family=o.defect_family,
            severity_label=o.severity_label,
            size_index=o.size_index,
            amplitude_index=o.amplitude_index,
            is_duplicate_flag=o.is_duplicate_flag,
            has_missing_data_flag=o.has_missing_data_flag,
        )

    return ComparisonDetailResponse(
        id=comp.id,
        comparison_code=comp.comparison_code,
        dataset_batch_id=comp.dataset_batch_id,
        division_scope=comp.division_scope,
        baseline_run_id=comp.baseline_run_id,
        target_run_id=comp.target_run_id,
        baseline_run_code=runs.get(comp.baseline_run_id),
        target_run_code=runs.get(comp.target_run_id),
        algorithm=comp.algorithm,
        chainage_tolerance=comp.chainage_tolerance,
        ambiguity_margin=comp.ambiguity_margin,
        summary_json=dict(comp.summary_json or {}),
        evaluation_json=dict(comp.evaluation_json or {}),
        data_source_type=comp.data_source_type,
        created_at=comp.created_at,
        items=[
            ComparisonItemResponse(
                id=it.id,
                baseline_obs=snap(it.baseline_obs_id),
                target_obs=snap(it.target_obs_id),
                match_status=it.match_status,
                match_method=it.match_method,
                confidence_score=it.confidence_score,
                spatial_delta=it.spatial_delta,
                size_delta=it.size_delta,
                amplitude_delta=it.amplitude_delta,
                reason_text=it.reason_text,
                is_duplicate_involved=it.is_duplicate_involved,
                has_missing_data=it.has_missing_data,
                inconsistent_asset_ref=it.inconsistent_asset_ref,
                ground_truth_correct=it.ground_truth_correct,
                review_decision=it.review_decision,
                review_rationale=it.review_rationale,
                reviewed_at=it.reviewed_at,
            )
            for it in items
        ],
        disclaimer=SYNTHETIC_DISCLAIMER,
    )


@router.post("/run", response_model=ComparisonDetailResponse, status_code=status.HTTP_201_CREATED)
def run_comparison(
    payload: RunComparisonRequest,
    request: Request,
    user: RunCompDep,
    db: DbDep,
) -> ComparisonDetailResponse:
    """Execute and persist a traceable run-on-run comparison without mutating originals."""
    base_run, tgt_run = _load_run_pair(db, payload.baseline_run_id, payload.target_run_id, user)
    base_obs = _fetch_obs_records(db, base_run.id)
    tgt_obs = _fetch_obs_records(db, tgt_run.id)

    outcomes = match_observations(
        base_obs,
        tgt_obs,
        algorithm=payload.algorithm,
        chainage_tolerance=payload.chainage_tolerance,
        ambiguity_margin=payload.ambiguity_margin,
    )
    metrics = evaluate_against_synthetic_ground_truth(base_obs, tgt_obs, outcomes)

    summary: dict[str, Any] = {
        "baseline_count": len(base_obs),
        "target_count": len(tgt_obs),
        "matched_count": sum(1 for o in outcomes if o.match_status == "MATCHED"),
        "ambiguous_count": sum(
            1 for o in outcomes if o.match_status == "AMBIGUOUS_REVIEW_REQUIRED"
        ),
        "new_count": sum(1 for o in outcomes if o.match_status == "NEW_OBSERVATION"),
        "missing_count": sum(1 for o in outcomes if o.match_status == "MISSING_FROM_TARGET"),
        "avg_confidence": round(
            sum(o.confidence_score for o in outcomes if o.baseline_obs_id and o.target_obs_id)
            / max(1, sum(1 for o in outcomes if o.baseline_obs_id and o.target_obs_id)),
            4,
        ),
    }

    comp = ComparisonRun(
        comparison_code=f"CMP-{uuid.uuid4().hex[:8].upper()}",
        dataset_batch_id=base_run.dataset_batch_id,
        division_scope=base_run.division_scope,
        baseline_run_id=base_run.id,
        target_run_id=tgt_run.id,
        algorithm=payload.algorithm,
        chainage_tolerance=payload.chainage_tolerance,
        ambiguity_margin=payload.ambiguity_margin,
        summary_json=summary,
        evaluation_json=asdict(metrics),
        data_source_type="synthetic",
        created_by_user_id=user.id,
    )
    db.add(comp)
    db.flush()

    for o in outcomes:
        db.add(
            ComparisonMatchItem(
                comparison_run_id=comp.id,
                baseline_obs_id=o.baseline_obs_id,
                target_obs_id=o.target_obs_id,
                match_status=o.match_status,
                match_method=o.match_method,
                confidence_score=o.confidence_score,
                spatial_delta=o.spatial_delta,
                size_delta=o.size_delta,
                amplitude_delta=o.amplitude_delta,
                reason_text=o.reason_text,
                is_duplicate_involved=o.is_duplicate_involved,
                has_missing_data=o.has_missing_data,
                inconsistent_asset_ref=o.inconsistent_asset_ref,
                ground_truth_correct=o.ground_truth_correct,
            )
        )

    append_audit_event(
        db,
        action="comparisons.executed",
        resource_type="comparison_run",
        resource_id=comp.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "comparison_code": comp.comparison_code,
            "algorithm": comp.algorithm,
            "summary": summary,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _build_detail(db, comp)


@router.post("/benchmark", response_model=BenchmarkResponse)
def benchmark_algorithms(
    payload: BenchmarkRequest,
    user: ReadCompDep,
    db: DbDep,
) -> BenchmarkResponse:
    """Compare EXACT_ID, GREEDY_PROXIMITY, and OPTIMAL_HUNGARIAN on a synthetic run pair."""
    base_run, tgt_run = _load_run_pair(db, payload.baseline_run_id, payload.target_run_id, user)
    base_obs = _fetch_obs_records(db, base_run.id)
    tgt_obs = _fetch_obs_records(db, tgt_run.id)

    algos: tuple[AlgorithmType, ...] = (
        "EXACT_ID",
        "GREEDY_PROXIMITY",
        "OPTIMAL_HUNGARIAN",
    )
    entries: list[BenchmarkEntry] = []
    note = ""
    for algo in algos:
        outcomes = match_observations(
            base_obs,
            tgt_obs,
            algorithm=algo,
            chainage_tolerance=payload.chainage_tolerance,
            ambiguity_margin=payload.ambiguity_margin,
        )
        m = evaluate_against_synthetic_ground_truth(base_obs, tgt_obs, outcomes)
        note = m.provenance_note
        entries.append(
            BenchmarkEntry(
                algorithm=algo,
                matched_count=sum(1 for o in outcomes if o.match_status == "MATCHED"),
                ambiguous_count=sum(
                    1 for o in outcomes if o.match_status == "AMBIGUOUS_REVIEW_REQUIRED"
                ),
                new_count=sum(1 for o in outcomes if o.match_status == "NEW_OBSERVATION"),
                missing_count=sum(1 for o in outcomes if o.match_status == "MISSING_FROM_TARGET"),
                precision=m.precision,
                recall=m.recall,
                f1_score=m.f1_score,
                false_match_rate=m.false_match_rate,
                unmatched_record_rate=m.unmatched_record_rate,
                true_positives=m.true_positives,
                false_positives=m.false_positives,
                false_negatives=m.false_negatives,
                total_ground_truth_pairs=m.total_ground_truth_pairs,
            )
        )
    return BenchmarkResponse(
        baseline_run_code=base_run.run_code,
        target_run_code=tgt_run.run_code,
        division_scope=base_run.division_scope,
        chainage_tolerance=payload.chainage_tolerance,
        entries=entries,
        provenance_note=note,
    )


@router.get("", response_model=list[ComparisonSummaryResponse])
def list_comparisons(user: ReadCompDep, db: DbDep) -> list[ComparisonSummaryResponse]:
    """List scoped comparison run history."""
    allowed = _allowed_divisions(user)
    rows = (
        db.execute(select(ComparisonRun).order_by(ComparisonRun.created_at.desc())).scalars().all()
    )
    visible = [r for r in rows if allowed is None or r.division_scope in allowed]
    run_codes = {r.id: r.run_code for r in db.execute(select(InspectionRun)).scalars().all()}
    return [
        ComparisonSummaryResponse(
            id=c.id,
            comparison_code=c.comparison_code,
            dataset_batch_id=c.dataset_batch_id,
            division_scope=c.division_scope,
            baseline_run_id=c.baseline_run_id,
            target_run_id=c.target_run_id,
            baseline_run_code=run_codes.get(c.baseline_run_id),
            target_run_code=run_codes.get(c.target_run_id),
            algorithm=c.algorithm,
            chainage_tolerance=c.chainage_tolerance,
            ambiguity_margin=c.ambiguity_margin,
            summary_json=dict(c.summary_json or {}),
            evaluation_json=dict(c.evaluation_json or {}),
            data_source_type=c.data_source_type,
            created_at=c.created_at,
        )
        for c in visible
    ]


@router.get("/{comparison_id}", response_model=ComparisonDetailResponse)
def get_comparison_detail(
    comparison_id: str,
    user: ReadCompDep,
    db: DbDep,
) -> ComparisonDetailResponse:
    comp = db.execute(
        select(ComparisonRun).where(ComparisonRun.id == comparison_id)
    ).scalar_one_or_none()
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comparison not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and comp.division_scope not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Out of division scope.")
    return _build_detail(db, comp)


@router.post("/{comparison_id}/items/{item_id}/review", response_model=ComparisonDetailResponse)
def review_match_item(
    comparison_id: str,
    item_id: str,
    payload: ReviewMatchItemRequest,
    request: Request,
    user: ReviewCompDep,
    db: DbDep,
) -> ComparisonDetailResponse:
    """Record human reviewer confirm/reject decision without altering original observations."""
    comp = db.execute(
        select(ComparisonRun).where(ComparisonRun.id == comparison_id)
    ).scalar_one_or_none()
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comparison not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and comp.division_scope not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Out of division scope.")

    item = db.execute(
        select(ComparisonMatchItem).where(
            ComparisonMatchItem.id == item_id,
            ComparisonMatchItem.comparison_run_id == comp.id,
        )
    ).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match item not found.")

    item.review_decision = payload.decision
    item.review_rationale = payload.rationale.strip()
    item.reviewed_by_user_id = user.id
    item.reviewed_at = utc_now()
    item.match_status = "CONFIRMED_MANUAL" if payload.decision == "CONFIRMED" else "REJECTED_MANUAL"

    append_audit_event(
        db,
        action="comparisons.item_reviewed",
        resource_type="comparison_match_item",
        resource_id=item.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "comparison_code": comp.comparison_code,
            "decision": payload.decision,
            "rationale": item.review_rationale,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _build_detail(db, comp)


@router.get("/{comparison_id}/export")
def export_comparison(
    comparison_id: str,
    user: ReadCompDep,
    db: DbDep,
    format: Literal["csv", "json"] = Query(default="csv"),
) -> Response:
    """Export provenance-stamped comparison report (CSV formula-injection neutralized)."""
    detail = get_comparison_detail(comparison_id=comparison_id, user=user, db=db)
    if format == "json":
        return Response(
            content=json.dumps(detail.model_dump(mode="json"), indent=2),
            media_type="application/json",
            headers={
                "Content-Disposition": (
                    f'attachment; filename="{detail.comparison_code}_comparison.json"'
                )
            },
        )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "comparison_code",
            "algorithm",
            "baseline_obs",
            "target_obs",
            "match_status",
            "confidence_score",
            "spatial_delta",
            "size_delta_dimensionless",
            "amplitude_delta_dimensionless",
            "review_decision",
            "reason",
            "disclaimer",
        ]
    )
    for it in detail.items:
        writer.writerow(
            [
                sanitize_csv_cell(detail.comparison_code),
                sanitize_csv_cell(it.match_method),
                sanitize_csv_cell(it.baseline_obs.obs_code if it.baseline_obs else ""),
                sanitize_csv_cell(it.target_obs.obs_code if it.target_obs else ""),
                sanitize_csv_cell(it.match_status),
                sanitize_csv_cell(it.confidence_score),
                sanitize_csv_cell(it.spatial_delta),
                sanitize_csv_cell(it.size_delta),
                sanitize_csv_cell(it.amplitude_delta),
                sanitize_csv_cell(it.review_decision),
                sanitize_csv_cell(it.reason_text),
                sanitize_csv_cell(SYNTHETIC_DISCLAIMER),
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{detail.comparison_code}_comparison.csv"'
        },
    )
