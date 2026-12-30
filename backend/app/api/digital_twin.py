"""Phase 11 Virtual Digital Twin Research Module API (Dimensionless Synthetic Data)."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import DbDep, require_permission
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

router = APIRouter(prefix="/api/v1/digital-twin", tags=["digital-twin"])

ReadTwinDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


@router.get("/specimens")
def list_twin_specimens(
    user: ReadTwinDep,
    db: DbDep,
    dataset_batch_id: str | None = Query(default=None),
) -> dict[str, Any]:
    """Return virtual rail/weld specimens with observation timelines & latest forecasts."""
    allowed = _allowed_divisions(user)
    batch: DatasetBatch | None = None
    if dataset_batch_id:
        batch = db.execute(
            select(DatasetBatch).where(DatasetBatch.id == dataset_batch_id)
        ).scalar_one_or_none()
    else:
        batch = db.execute(
            select(DatasetBatch).order_by(DatasetBatch.created_at.desc()).limit(1)
        ).scalar_one_or_none()

    if batch is None:
        return {
            "batch": None,
            "specimens": [],
            "disclaimer": (
                "VIRTUAL RESEARCH SIMULATION ONLY: Not a validated physical railway Digital Twin."
            ),
        }

    spec_stmt = select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id)
    if allowed is not None:
        spec_stmt = spec_stmt.where(ResearchSpecimen.division_scope.in_(allowed))
    specimens = db.execute(spec_stmt.order_by(ResearchSpecimen.specimen_code)).scalars().all()
    spec_ids = [s.id for s in specimens]

    runs_map = {
        r.id: r
        for r in db.execute(select(InspectionRun).where(InspectionRun.dataset_batch_id == batch.id))
        .scalars()
        .all()
    }
    obs_by_spec: dict[str, list[DefectObservation]] = {}
    pred_by_spec: dict[str, PredictionRecord] = {}

    if spec_ids:
        for o in (
            db.execute(
                select(DefectObservation).where(
                    DefectObservation.specimen_id.in_(spec_ids),
                    DefectObservation.is_duplicate_flag.is_(False),
                )
            )
            .scalars()
            .all()
        ):
            if o.specimen_id:
                obs_by_spec.setdefault(o.specimen_id, []).append(o)

        latest_mv = db.execute(
            select(ModelVersion)
            .where(ModelVersion.training_batch_id == batch.id)
            .order_by(ModelVersion.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()
        if latest_mv:
            for pr in (
                db.execute(
                    select(PredictionRecord).where(
                        PredictionRecord.model_version_id == latest_mv.id,
                        PredictionRecord.specimen_id.in_(spec_ids),
                    )
                )
                .scalars()
                .all()
            ):
                pred_by_spec[pr.specimen_id] = pr

    items: list[dict[str, Any]] = []
    for sp in specimens:
        obs_list = sorted(
            obs_by_spec.get(sp.id, []),
            key=lambda o: (
                runs_map[o.inspection_run_id].run_sequence
                if o.inspection_run_id in runs_map
                else 0,
                o.obs_code,
            ),
        )
        timeline = [
            {
                "run_sequence": (
                    runs_map[o.inspection_run_id].run_sequence
                    if o.inspection_run_id in runs_map
                    else 0
                ),
                "run_code": (
                    runs_map[o.inspection_run_id].run_code
                    if o.inspection_run_id in runs_map
                    else "N/A"
                ),
                "obs_code": o.obs_code,
                "zone_label": o.zone_label,
                "defect_family": o.defect_family,
                "severity_label": o.severity_label,
                "size_index": o.size_index,
                "amplitude_index": o.amplitude_index,
                "exposure_index": (
                    runs_map[o.inspection_run_id].exposure_index
                    if o.inspection_run_id in runs_map
                    else None
                ),
            }
            for o in obs_list
            if o.size_index is not None
        ]
        pr_rec = pred_by_spec.get(sp.id)
        items.append(
            {
                "id": sp.id,
                "specimen_code": sp.specimen_code,
                "specimen_type": sp.specimen_type,
                "division_scope": sp.division_scope,
                "corridor_label": sp.corridor_label,
                "chainage_index": sp.chainage_index,
                "rail_side": sp.rail_side,
                "data_source_type": sp.data_source_type,
                "timeline": timeline,
                "forecast": (
                    {
                        "horizon_runs": pr_rec.horizon_runs,
                        "predicted_size_index": pr_rec.predicted_size_index,
                        "interval_lower_90": pr_rec.interval_lower,
                        "interval_upper_90": pr_rec.interval_upper,
                    }
                    if pr_rec
                    else None
                ),
            }
        )

    return {
        "batch": {"id": batch.id, "batch_code": batch.batch_code, "name": batch.name},
        "specimens": items,
        "assumptions": [
            "Virtual rail geometry is an illustrative Vignoles-style conceptual section.",
            "Flaw marker volume scales monotonically with dimensionless synthetic size_index.",
            "Forecast uncertainty bounds reflect empirical synthetic residual quantiles (90%).",
            "Not calibrated to real ultrasonic beam paths, steel grades, or axle loads.",
        ],
        "disclaimer": (
            f"VIRTUAL RESEARCH SIMULATION ONLY — NOT A VALIDATED PHYSICAL DIGITAL TWIN. "
            f"{SYNTHETIC_DISCLAIMER}"
        ),
    }


@router.get("/specimens/{specimen_id}")
def get_twin_specimen(specimen_id: str, user: ReadTwinDep, db: DbDep) -> dict[str, Any]:
    sp = db.execute(
        select(ResearchSpecimen).where(ResearchSpecimen.id == specimen_id)
    ).scalar_one_or_none()
    if sp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specimen not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and sp.division_scope not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    res = list_twin_specimens(user=user, db=db, dataset_batch_id=sp.dataset_batch_id)
    match = next((s for s in res["specimens"] if s["id"] == specimen_id), None)
    if match is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specimen not found.")
    return {"specimen": match, "disclaimer": res["disclaimer"]}
