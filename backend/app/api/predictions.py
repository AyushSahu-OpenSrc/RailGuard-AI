"""Phase 10 AI/ML Research Prediction Engine APIs (Synthetic Data Only)."""

import csv
import io
import json
import uuid
from dataclasses import asdict
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field
from railguard_ml.forecasting import ForecastInputPoint, train_and_evaluate_suite
from railguard_ml.sensitivity import run_sensitivity_experiments
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import Permission, Role
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    InspectionRun,
    ModelVersion,
    PredictionRecord,
    ResearchSpecimen,
)
from app.models.security import User
from app.services.audit import append_audit_event
from app.services.synthetic_generator import sanitize_csv_cell

router = APIRouter(prefix="/api/v1/predictions", tags=["predictions"])

ReadPredDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]


class TrainForecastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_batch_id: str
    division_scope: str | None = Field(default=None, max_length=16)
    random_seed: int = Field(default=42, ge=1, le=999999)
    horizon_runs: int = Field(default=1, ge=1, le=4)
    repeated_splits: int = Field(default=5, ge=1, le=10)


class SensitivityRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_batch_id: str
    division_scope: str | None = Field(default=None, max_length=16)
    random_seed: int = Field(default=42, ge=1, le=999999)
    repeated_splits: int = Field(default=3, ge=1, le=5)


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


@router.post("/train", status_code=status.HTTP_201_CREATED)
def train_forecast_models(
    payload: TrainForecastRequest,
    request: Request,
    user: ReadPredDep,
    db: DbDep,
) -> dict[str, Any]:
    """Train reproducible baseline & ML models on synthetic batch data."""
    batch = db.execute(
        select(DatasetBatch).where(DatasetBatch.id == payload.dataset_batch_id)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset batch not found."
        )

    allowed = _allowed_divisions(user)
    req_div = payload.division_scope.strip().upper() if payload.division_scope else None
    if req_div == "ALL":
        req_div = None
    if allowed is not None:
        if req_div is not None and req_div not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized for the requested division scope.",
            )
        batch_divs = {d.upper() for d in (batch.division_scopes or [])}
        accessible = sorted(batch_divs & allowed)
        if not accessible:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No division scope access to this batch.",
            )
        effective_divs: set[str] | None = {req_div} if req_div else set(accessible)
    else:
        effective_divs = {req_div} if req_div else None

    obs_stmt = select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id)
    if effective_divs is not None:
        obs_stmt = obs_stmt.where(DefectObservation.division_scope.in_(effective_divs))
    observations = db.execute(obs_stmt).scalars().all()
    if not observations:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No observations available for training.",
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

    input_pts: list[ForecastInputPoint] = []
    for o in observations:
        r = runs_map.get(o.inspection_run_id)
        if r is None:
            continue
        sp = specs_map.get(o.specimen_id) if o.specimen_id else None
        key = o.track_defect_uid or (sp.specimen_code if sp else o.obs_code)
        input_pts.append(
            ForecastInputPoint(
                obs_id=o.id,
                track_key=key,
                specimen_id=o.specimen_id,
                specimen_code=sp.specimen_code if sp else None,
                division_scope=o.division_scope,
                zone_label=o.zone_label,
                defect_family=o.defect_family,
                run_sequence=r.run_sequence,
                run_date=r.run_date,
                exposure_index=r.exposure_index,
                size_index=o.size_index,
                amplitude_index=o.amplitude_index,
                is_duplicate_flag=o.is_duplicate_flag,
            )
        )

    suite = train_and_evaluate_suite(
        input_pts,
        random_seed=payload.random_seed,
        horizon_runs=payload.horizon_runs,
        repeated_splits=payload.repeated_splits,
    )

    model_code = f"MDL-{uuid.uuid4().hex[:8].upper()}"
    # Hard safety invariant: synthetic models MUST have validated_for_field_use=False
    mv = ModelVersion(
        model_code=model_code,
        algorithm_name=suite.best_model_name or "INSUFFICIENT_DATA",
        version_tag="0.11.0",
        training_batch_id=batch.id,
        data_source_type=batch.data_source_type,
        validated_for_field_use=False,
        metrics_json={
            "status": suite.status,
            "random_seed": suite.random_seed,
            "horizon_runs": suite.horizon_runs,
            "repeated_splits": suite.repeated_splits,
            "selection_protocol": suite.selection_protocol,
            "test_leader_name": suite.test_leader_name,
            "val_vs_test_winner_match": suite.val_vs_test_winner_match,
            "total_step_pairs": suite.total_step_pairs,
            "train_pairs": suite.train_pairs,
            "val_pairs": suite.val_pairs,
            "test_pairs": suite.test_pairs,
            "unique_tracks": suite.unique_tracks,
            "excluded_duplicates": suite.excluded_duplicates,
            "excluded_missing": suite.excluded_missing,
            "xgboost_available": suite.xgboost_available,
            "xgboost_note": suite.xgboost_note,
            "best_model_name": suite.best_model_name,
            "models": [asdict(m) for m in suite.models],
            "split_summaries": [asdict(s) for s in suite.split_summaries],
            "batch_code": batch.batch_code,
            "division_scope": req_div or "ALL",
            "forecasts_preview": [asdict(f) for f in suite.forecasts],
        },
        disclaimer=SYNTHETIC_DISCLAIMER,
    )
    db.add(mv)
    db.flush()

    for fc in suite.forecasts:
        if fc.specimen_id is None:
            continue
        db.add(
            PredictionRecord(
                model_version_id=mv.id,
                specimen_id=fc.specimen_id,
                track_defect_uid=fc.track_key,
                division_scope=fc.division_scope,
                horizon_runs=fc.horizon_runs,
                predicted_size_index=fc.predicted_size_index,
                interval_lower=fc.interval_lower_90,
                interval_upper=fc.interval_upper_90,
                data_source_type=batch.data_source_type,
                disclaimer=SYNTHETIC_DISCLAIMER,
            )
        )
    db.flush()

    append_audit_event(
        db,
        action="predictions.model_trained",
        resource_type="model_version",
        resource_id=mv.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={
            "model_code": model_code,
            "status": suite.status,
            "best_model": suite.best_model_name,
            "seed": suite.random_seed,
            "step_pairs": suite.total_step_pairs,
        },
        commit=True,
    )
    return {
        "id": mv.id,
        "model_code": mv.model_code,
        "algorithm_name": mv.algorithm_name,
        "version_tag": mv.version_tag,
        "training_batch_id": mv.training_batch_id,
        "data_source_type": mv.data_source_type,
        "validated_for_field_use": mv.validated_for_field_use,
        "metrics_json": mv.metrics_json,
        "disclaimer": mv.disclaimer,
        "created_at": mv.created_at.isoformat(),
    }


def _model_visible(mv: ModelVersion, allowed: set[str] | None, db: DbDep) -> bool:
    if allowed is None:
        return True
    scope = str((mv.metrics_json or {}).get("division_scope", "")).upper()
    if scope in allowed:
        return True
    if mv.training_batch_id:
        batch = db.execute(
            select(DatasetBatch).where(DatasetBatch.id == mv.training_batch_id)
        ).scalar_one_or_none()
        if batch is not None:
            b_divs = {d.strip().upper() for d in (batch.division_scopes or [])}
            return bool(b_divs and b_divs.issubset(allowed))
    return False


@router.get("/models")
def list_models(user: ReadPredDep, db: DbDep) -> list[dict[str, Any]]:
    """List persisted synthetic model evaluation versions scoped by ABAC."""
    allowed = _allowed_divisions(user)
    rows = (
        db.execute(select(ModelVersion).order_by(ModelVersion.created_at.desc()).limit(30))
        .scalars()
        .all()
    )
    visible = [m for m in rows if _model_visible(m, allowed, db)]
    return [
        {
            "id": m.id,
            "model_code": m.model_code,
            "algorithm_name": m.algorithm_name,
            "version_tag": m.version_tag,
            "training_batch_id": m.training_batch_id,
            "data_source_type": m.data_source_type,
            "validated_for_field_use": m.validated_for_field_use,
            "metrics_json": m.metrics_json,
            "disclaimer": m.disclaimer,
            "created_at": m.created_at.isoformat(),
        }
        for m in visible
    ]


@router.get("/models/{model_id}/export")
def export_model_report(
    model_id: str,
    user: ReadPredDep,
    db: DbDep,
    request: Request,
    fmt: Literal["csv", "json"] = Query(default="csv", alias="format"),
) -> Response:
    """Export model evaluation metrics with mandatory synthetic provenance tag."""
    mv = db.execute(select(ModelVersion).where(ModelVersion.id == model_id)).scalar_one_or_none()
    if mv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Model version not found."
        )
    if not _model_visible(mv, _allowed_divisions(user), db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to export this model version.",
        )

    append_audit_event(
        db,
        action="predictions.exported",
        resource_type="model_version",
        resource_id=mv.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={"model_code": mv.model_code, "format": fmt},
        commit=True,
    )

    if fmt == "json":
        return Response(
            content=json.dumps(
                {
                    "model_code": mv.model_code,
                    "validated_for_field_use": mv.validated_for_field_use,
                    "data_source_type": mv.data_source_type,
                    "disclaimer": mv.disclaimer,
                    "metrics_json": mv.metrics_json,
                },
                indent=2,
            ),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{mv.model_code}.json"'},
        )

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([f"# {SYNTHETIC_DISCLAIMER}"])
    w.writerow(
        [
            "model_code",
            "model_name",
            "family",
            "val_mae",
            "val_rmse",
            "val_r2",
            "test_mae",
            "test_rmse",
            "test_r2",
            "vs_baseline_rmse_pct",
            "interval_half_width_90",
            "coverage_90_pct",
        ]
    )
    for row in (mv.metrics_json or {}).get("models", []):
        w.writerow(
            [
                sanitize_csv_cell(v)
                for v in [
                    mv.model_code,
                    row.get("model_name"),
                    row.get("algorithm_family"),
                    row.get("val_mae"),
                    row.get("val_rmse"),
                    row.get("val_r2"),
                    row.get("test_mae"),
                    row.get("test_rmse"),
                    row.get("test_r2"),
                    row.get("vs_baseline_rmse_pct"),
                    row.get("interval_half_width_90"),
                    row.get("coverage_90_pct"),
                ]
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{mv.model_code}.csv"'},
    )


@router.post("/sensitivity")
def evaluate_sensitivity(
    payload: SensitivityRequest,
    user: ReadPredDep,
    db: DbDep,
) -> dict[str, Any]:
    """Run reproducible ML robustness & chronological temporal holdout sweeps."""
    batch = db.execute(
        select(DatasetBatch).where(DatasetBatch.id == payload.dataset_batch_id)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset batch not found."
        )

    allowed = _allowed_divisions(user)
    req_div = payload.division_scope.strip().upper() if payload.division_scope else None
    if req_div == "ALL":
        req_div = None
    if allowed is not None:
        if req_div is not None and req_div not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized for the requested division scope.",
            )
        batch_divs = {d.upper() for d in (batch.division_scopes or [])}
        accessible = sorted(batch_divs & allowed)
        if not accessible:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No division scope access to this batch.",
            )
        effective_divs: set[str] | None = {req_div} if req_div else set(accessible)
    else:
        effective_divs = {req_div} if req_div else None

    obs_stmt = select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id)
    if effective_divs is not None:
        obs_stmt = obs_stmt.where(DefectObservation.division_scope.in_(effective_divs))
    observations = db.execute(obs_stmt).scalars().all()
    if not observations:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No observations available for sensitivity analysis.",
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

    points: list[ForecastInputPoint] = []
    for obs in observations:
        run = runs_map.get(obs.inspection_run_id)
        if run is None:
            continue
        spec = specs_map.get(obs.specimen_id) if obs.specimen_id else None
        points.append(
            ForecastInputPoint(
                obs_id=obs.id,
                track_key=obs.track_defect_uid or (spec.specimen_code if spec else obs.id),
                specimen_id=obs.specimen_id,
                specimen_code=spec.specimen_code if spec else None,
                division_scope=obs.division_scope,
                zone_label=obs.zone_label,
                defect_family=obs.defect_family,
                run_sequence=run.run_sequence,
                run_date=run.run_date,
                exposure_index=run.exposure_index,
                size_index=obs.size_index,
                amplitude_index=obs.amplitude_index,
                is_duplicate_flag=bool(obs.is_duplicate_flag),
            )
        )

    result = run_sensitivity_experiments(
        points,
        random_seed=payload.random_seed,
        repeated_splits=payload.repeated_splits,
    )
    result["dataset_batch_id"] = batch.id
    result["batch_code"] = batch.batch_code
    return result
