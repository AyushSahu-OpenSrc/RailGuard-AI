"""Live dashboard summary API returning real DB counts and recent activity (ABAC-scoped)."""

from typing import Any

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import CurrentUserDep, DbDep
from app.core.rbac import Permission, Role, has_permission
from app.models.agents import AgentWorkflowRun
from app.models.assets import RailWeldAsset
from app.models.comparisons import ComparisonRun
from app.models.research import (
    DatasetBatch,
    DefectObservation,
    HumanReviewRecord,
    InspectionRun,
    ModelVersion,
    ResearchSpecimen,
)
from app.models.security import AuditEvent, User
from app.models.trends import TrendAnalysisRun

router = APIRouter(prefix="/api/v1/dashboard", tags=["dashboard"])


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


@router.get("/summary")
def get_dashboard_summary(user: CurrentUserDep, db: DbDep) -> dict[str, Any]:
    """Return real persisted counts and recent activity visible to the caller."""
    can_analyze = has_permission(user.role, Permission.ANALYSIS_READ)
    can_assets = has_permission(user.role, Permission.ASSETS_READ)
    can_audit = has_permission(user.role, Permission.ADMIN_AUDIT_READ)
    allowed = _allowed_divisions(user)

    metrics: dict[str, int] = {
        "dataset_batches": 0,
        "virtual_specimens": 0,
        "inspection_runs": 0,
        "observations": 0,
        "missing_observations": 0,
        "duplicate_observations": 0,
        "assets": 0,
        "comparisons": 0,
        "trend_runs": 0,
        "model_versions": 0,
        "agent_workflows": 0,
        "pending_reviews": 0,
    }
    latest_model: dict[str, Any] | None = None
    latest_trend: dict[str, Any] | None = None
    recent_activity: list[dict[str, Any]] = []
    model_comparison: list[dict[str, Any]] = []
    trend_breakdown: list[dict[str, Any]] = []
    growth_series: list[dict[str, Any]] = []
    network_specimens: list[dict[str, Any]] = []

    if can_analyze:
        batches = (
            db.execute(select(DatasetBatch).order_by(DatasetBatch.created_at.desc()))
            .scalars()
            .all()
        )
        visible_batches = [
            b
            for b in batches
            if allowed is None
            or bool({d.strip().upper() for d in (b.division_scopes or [])} & allowed)
        ]
        metrics["dataset_batches"] = len(visible_batches)

        # Real run-on-run synthetic defect growth series for Command Center chart
        if visible_batches:
            latest_batch = visible_batches[0]
            run_stmt_g = (
                select(
                    InspectionRun.run_sequence,
                    func.avg(DefectObservation.size_index),
                    func.max(DefectObservation.size_index),
                    func.count(DefectObservation.id),
                )
                .join(DefectObservation, DefectObservation.inspection_run_id == InspectionRun.id)
                .where(
                    InspectionRun.dataset_batch_id == latest_batch.id,
                    DefectObservation.size_index.is_not(None),
                    DefectObservation.is_duplicate_flag.is_(False),
                )
                .group_by(InspectionRun.run_sequence)
                .order_by(InspectionRun.run_sequence.asc())
            )
            if allowed is not None:
                run_stmt_g = run_stmt_g.where(InspectionRun.division_scope.in_(allowed))
            rows_g = db.execute(run_stmt_g).all()
            for seq, avg_sz, max_sz, cnt in rows_g:
                seq_i = int(seq) if isinstance(seq, int | float) else 0
                avg_f = float(avg_sz) if isinstance(avg_sz, int | float) else 0.0
                max_f = float(max_sz) if isinstance(max_sz, int | float) else 0.0
                cnt_i = int(cnt) if isinstance(cnt, int | float) else 0
                growth_series.append(
                    {
                        "run_sequence": seq_i,
                        "run_label": f"Run {seq_i}",
                        "avg_size": round(avg_f, 2),
                        "max_size": round(max_f, 2),
                        "obs_count": cnt_i,
                    }
                )

            # Virtual specimens for interactive synthetic network diagram (real DB rows)
            sp_net_stmt = (
                select(ResearchSpecimen)
                .where(ResearchSpecimen.dataset_batch_id == latest_batch.id)
                .order_by(ResearchSpecimen.chainage_index.asc())
                .limit(12)
            )
            if allowed is not None:
                sp_net_stmt = sp_net_stmt.where(ResearchSpecimen.division_scope.in_(allowed))
            net_specs = db.execute(sp_net_stmt).scalars().all()
            if net_specs:
                spec_ids = [s.id for s in net_specs]
                obs_net = (
                    db.execute(
                        select(DefectObservation)
                        .where(
                            DefectObservation.specimen_id.in_(spec_ids),
                            DefectObservation.is_duplicate_flag.is_(False),
                        )
                        .order_by(DefectObservation.id.desc())
                    )
                    .scalars()
                    .all()
                )
                latest_obs_by_spec: dict[str, DefectObservation] = {}
                for ob in obs_net:
                    if ob.specimen_id and ob.specimen_id not in latest_obs_by_spec:
                        latest_obs_by_spec[ob.specimen_id] = ob
                for sp in net_specs:
                    lo = latest_obs_by_spec.get(sp.id)
                    meta = sp.metadata_json or {}
                    network_specimens.append(
                        {
                            "id": sp.id,
                            "batch_id": latest_batch.id,
                            "batch_code": latest_batch.batch_code,
                            "specimen_code": sp.specimen_code,
                            "specimen_type": sp.specimen_type,
                            "division_scope": sp.division_scope,
                            "corridor_label": sp.corridor_label,
                            "chainage_index": round(float(sp.chainage_index), 2),
                            "pattern_profile": str(meta.get("pattern_profile", "SYNTHETIC_DEMO")),
                            "latest_size_index": (
                                round(float(lo.size_index), 2)
                                if lo is not None and lo.size_index is not None
                                else None
                            ),
                            "latest_severity": lo.severity_label if lo is not None else "UNKNOWN",
                        }
                    )

        sp_stmt = select(func.count(ResearchSpecimen.id))
        run_stmt = select(func.count(InspectionRun.id))
        obs_stmt = select(func.count(DefectObservation.id))
        miss_stmt = select(func.count(DefectObservation.id)).where(
            DefectObservation.has_missing_data_flag.is_(True)
        )
        dup_stmt = select(func.count(DefectObservation.id)).where(
            DefectObservation.is_duplicate_flag.is_(True)
        )
        rev_stmt = select(func.count(HumanReviewRecord.id)).where(
            HumanReviewRecord.review_status == "PENDING_REVIEW"
        )
        cmp_stmt = select(func.count(ComparisonRun.id))
        trd_stmt = select(func.count(TrendAnalysisRun.id))
        agt_stmt = select(func.count(AgentWorkflowRun.id))

        if allowed is not None:
            sp_stmt = sp_stmt.where(ResearchSpecimen.division_scope.in_(allowed))
            run_stmt = run_stmt.where(InspectionRun.division_scope.in_(allowed))
            obs_stmt = obs_stmt.where(DefectObservation.division_scope.in_(allowed))
            miss_stmt = miss_stmt.where(DefectObservation.division_scope.in_(allowed))
            dup_stmt = dup_stmt.where(DefectObservation.division_scope.in_(allowed))
            rev_stmt = rev_stmt.where(HumanReviewRecord.division_scope.in_(allowed))
            cmp_stmt = cmp_stmt.where(ComparisonRun.division_scope.in_(allowed))
            trd_stmt = trd_stmt.where(TrendAnalysisRun.division_scope.in_(allowed))
            agt_stmt = agt_stmt.where(AgentWorkflowRun.division_scope.in_(allowed))

        metrics["virtual_specimens"] = int(db.execute(sp_stmt).scalar_one())
        metrics["inspection_runs"] = int(db.execute(run_stmt).scalar_one())
        metrics["observations"] = int(db.execute(obs_stmt).scalar_one())
        metrics["missing_observations"] = int(db.execute(miss_stmt).scalar_one())
        metrics["duplicate_observations"] = int(db.execute(dup_stmt).scalar_one())
        metrics["pending_reviews"] = int(db.execute(rev_stmt).scalar_one())
        metrics["comparisons"] = int(db.execute(cmp_stmt).scalar_one())
        metrics["trend_runs"] = int(db.execute(trd_stmt).scalar_one())
        metrics["agent_workflows"] = int(db.execute(agt_stmt).scalar_one())

        models = (
            db.execute(select(ModelVersion).order_by(ModelVersion.created_at.desc()).limit(10))
            .scalars()
            .all()
        )
        visible_models = [
            m
            for m in models
            if allowed is None
            or str((m.metrics_json or {}).get("division_scope", "ALL")).upper() in allowed
        ]
        metrics["model_versions"] = len(visible_models)
        if visible_models:
            mv = visible_models[0]
            mj = mv.metrics_json or {}
            model_rows = mj.get("models", [])
            best_row = next(
                (r for r in model_rows if r.get("model_name") == mv.algorithm_name),
                None,
            )
            for mr in model_rows:
                model_comparison.append(
                    {
                        "model_name": str(mr.get("model_name", ""))
                        .replace("NAIVE_PERSISTENCE", "Naive")
                        .replace("LINEAR_REGRESSION", "Linear")
                        .replace("RANDOM_FOREST", "Random Forest")
                        .replace("GRADIENT_BOOSTING", "Grad. Boosting"),
                        "val_rmse": round(float(mr.get("val_rmse", 0.0)), 3),
                        "test_rmse": round(float(mr.get("test_rmse", 0.0)), 3),
                        "test_r2": (
                            round(float(mr["test_r2"]), 3)
                            if mr.get("test_r2") is not None
                            else None
                        ),
                    }
                )
            latest_model = {
                "model_code": mv.model_code,
                "algorithm_name": mv.algorithm_name,
                "status": mj.get("status"),
                "test_rmse": best_row.get("test_rmse") if best_row else None,
                "test_r2": best_row.get("test_r2") if best_row else None,
                "validated_for_field_use": mv.validated_for_field_use,
            }

        t_stmt = select(TrendAnalysisRun).order_by(TrendAnalysisRun.created_at.desc()).limit(1)
        if allowed is not None:
            t_stmt = t_stmt.where(TrendAnalysisRun.division_scope.in_(allowed))
        t_row = db.execute(t_stmt).scalar_one_or_none()
        if t_row is not None:
            ts = t_row.summary_json or {}
            latest_trend = {
                "analysis_code": t_row.analysis_code,
                "total_tracks": ts.get("total_tracks", 0),
                "accelerating_tracks": ts.get("accelerating_tracks", 0),
                "steady_growth_tracks": ts.get("steady_growth_tracks", 0),
                "total_change_events": ts.get("total_change_events", 0),
            }
            for lbl, key, color in [
                ("Accelerating", "accelerating_tracks", "#f59e0b"),
                ("Steady Growth", "steady_growth_tracks", "#2563eb"),
                ("Noisy Growth", "noisy_growth_tracks", "#8b5cf6"),
                ("Stable", "stable_tracks", "#10b981"),
                ("Insufficient", "insufficient_data_tracks", "#94a3b8"),
            ]:
                cnt = int(ts.get(key, 0) or 0)
                if cnt > 0:
                    trend_breakdown.append({"label": lbl, "count": cnt, "color": color})

    if can_assets:
        a_stmt = select(func.count(RailWeldAsset.id)).where(RailWeldAsset.archived_at.is_(None))
        if allowed is not None:
            a_stmt = a_stmt.where(RailWeldAsset.division_scope.in_(allowed))
        metrics["assets"] = int(db.execute(a_stmt).scalar_one())

    if can_audit:
        evts = (
            db.execute(select(AuditEvent).order_by(AuditEvent.id.desc()).limit(6)).scalars().all()
        )
        recent_activity = [
            {
                "id": e.id,
                "action": e.action,
                "decision": e.decision,
                "actor_email": e.actor_email or "system",
                "created_at": e.created_at,
            }
            for e in evts
        ]

    complete_obs = max(
        0,
        metrics["observations"]
        - metrics["missing_observations"]
        - metrics["duplicate_observations"],
    )
    completeness_pct = (
        round((complete_obs / metrics["observations"]) * 100.0, 1)
        if metrics["observations"] > 0
        else 0.0
    )

    workflow_readiness = {
        "imported": metrics["dataset_batches"] > 0,
        "inspected": metrics["inspection_runs"] > 0 and metrics["observations"] > 0,
        "matched": metrics["comparisons"] > 0,
        "trends": metrics["trend_runs"] > 0,
        "forecasted": metrics["model_versions"] > 0,
        "twin_ready": metrics["virtual_specimens"] > 0,
        "agents_run": metrics["agent_workflows"] > 0,
        "reports_ready": metrics["dataset_batches"] > 0 and metrics["model_versions"] > 0,
    }

    return {
        "metrics": metrics,
        "completeness_pct": completeness_pct,
        "latest_model": latest_model,
        "latest_trend": latest_trend,
        "growth_series": growth_series,
        "model_comparison": model_comparison,
        "trend_breakdown": trend_breakdown,
        "network_specimens": network_specimens,
        "workflow_readiness": workflow_readiness,
        "recent_activity": recent_activity,
        "data_source_type": "synthetic",
        "advisory_only": True,
        "limitations": [
            "Synthetic dimensionless research data only (not calibrated railway measurements).",
            "No Indian Railways / RDSO approval or operational safety certification claimed.",
            "All findings, ML intervals, and agent outputs require qualified human review.",
        ],
    }
