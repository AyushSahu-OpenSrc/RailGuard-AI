"""Phase 12 Bounded Agentic AI Orchestration API (7 Deterministic Read-Only Agents)."""

import uuid
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.api.deps import DbDep, get_client_ip, get_request_id, require_permission
from app.core.rbac import Permission, Role
from app.core.security import utc_now
from app.models.agents import AgentStepLog, AgentWorkflowRun
from app.models.comparisons import ComparisonRun
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    HumanReviewRecord,
    ModelVersion,
    ResearchSpecimen,
)
from app.models.security import User
from app.models.trends import TrendAnalysisRun
from app.services.audit import append_audit_event

router = APIRouter(prefix="/api/v1/agents", tags=["agents"])

ReadAgentDep = Annotated[User, Depends(require_permission(Permission.ANALYSIS_READ))]
ApproveAgentDep = Annotated[User, Depends(require_permission(Permission.REVIEW_WRITE))]


class RunAgentWorkflowRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_batch_id: str
    objective: str = Field(
        default=(
            "Synthesize advisory research summary across QA, comparisons, trends, and uncertainty."
        ),
        min_length=5,
        max_length=240,
    )


class ApproveWorkflowRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["APPROVED_ADVISORY", "REJECTED"]
    rationale: str = Field(min_length=5, max_length=500)


def _allowed_divisions(user: User) -> set[str] | None:
    scopes = {s.strip().upper() for s in (user.division_scopes or [])}
    if "*" in scopes and user.role == Role.SECURITY_ADMIN.value:
        return None
    return scopes


def _serialize_workflow(db: DbDep, wf: AgentWorkflowRun) -> dict[str, Any]:
    steps = (
        db.execute(
            select(AgentStepLog)
            .where(AgentStepLog.workflow_run_id == wf.id)
            .order_by(AgentStepLog.step_order)
        )
        .scalars()
        .all()
    )
    return {
        "id": wf.id,
        "workflow_code": wf.workflow_code,
        "dataset_batch_id": wf.dataset_batch_id,
        "division_scope": wf.division_scope,
        "provider_mode": wf.provider_mode,
        "objective": wf.objective,
        "approval_status": wf.approval_status,
        "summary_markdown": wf.summary_markdown,
        "citations_json": wf.citations_json,
        "data_source_type": wf.data_source_type,
        "review_rationale": wf.review_rationale,
        "reviewed_at": wf.reviewed_at.isoformat() if wf.reviewed_at else None,
        "created_at": wf.created_at.isoformat(),
        "steps": [
            {
                "step_order": s.step_order,
                "agent_name": s.agent_name,
                "tool_scope": s.tool_scope,
                "status": s.status,
                "output_summary": s.output_summary,
                "output_json": s.output_json,
                "executed_at": s.executed_at.isoformat(),
            }
            for s in steps
        ],
        "disclaimer": (
            "DETERMINISTIC LOCAL ADVISORY AGENTS ONLY: Read-only research tools; "
            "no external LLM call, no autonomous railway control. "
            f"{SYNTHETIC_DISCLAIMER}"
        ),
    }


@router.post("/workflows/run", status_code=status.HTTP_201_CREATED)
def run_agent_workflow(
    payload: RunAgentWorkflowRequest,
    request: Request,
    user: ReadAgentDep,
    db: DbDep,
) -> dict[str, Any]:
    """Execute the 7 bounded deterministic read-only research-support agents."""
    batch = db.execute(
        select(DatasetBatch).where(DatasetBatch.id == payload.dataset_batch_id)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset batch not found."
        )

    allowed = _allowed_divisions(user)
    batch_divs = {d.upper() for d in (batch.division_scopes or [])}
    if allowed is not None and not (batch_divs & allowed):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to run agents on this division scope.",
        )
    scope_label = "ALL" if allowed is None else sorted(batch_divs & allowed)[0]

    # Collect strictly read-only, prompt-injection-isolated structured facts
    obs = (
        db.execute(select(DefectObservation).where(DefectObservation.dataset_batch_id == batch.id))
        .scalars()
        .all()
    )
    specs = (
        db.execute(select(ResearchSpecimen).where(ResearchSpecimen.dataset_batch_id == batch.id))
        .scalars()
        .all()
    )
    comps = (
        db.execute(
            select(ComparisonRun)
            .where(ComparisonRun.dataset_batch_id == batch.id)
            .order_by(ComparisonRun.created_at.desc())
            .limit(1)
        )
        .scalars()
        .all()
    )
    trends = (
        db.execute(
            select(TrendAnalysisRun)
            .where(TrendAnalysisRun.dataset_batch_id == batch.id)
            .order_by(TrendAnalysisRun.created_at.desc())
            .limit(1)
        )
        .scalars()
        .all()
    )
    models = (
        db.execute(
            select(ModelVersion)
            .where(ModelVersion.training_batch_id == batch.id)
            .order_by(ModelVersion.created_at.desc())
            .limit(1)
        )
        .scalars()
        .all()
    )
    pending_reviews = (
        db.execute(
            select(HumanReviewRecord).where(HumanReviewRecord.review_status == "PENDING_REVIEW")
        )
        .scalars()
        .all()
    )

    dup_cnt = sum(1 for o in obs if o.is_duplicate_flag)
    miss_cnt = sum(1 for o in obs if o.size_index is None or o.amplitude_index is None)
    zones: dict[str, int] = {}
    for o in obs:
        zones[o.zone_label] = zones.get(o.zone_label, 0) + 1

    latest_comp = comps[0] if comps else None
    latest_trend = trends[0] if trends else None
    latest_model = models[0] if models else None
    model_metrics = (latest_model.metrics_json or {}) if latest_model else {}
    trend_summary = (latest_trend.summary_json or {}) if latest_trend else {}

    wf_code = f"AGT-{uuid.uuid4().hex[:8].upper()}"
    citations: list[dict[str, Any]] = [
        {"type": "dataset_batch", "code": batch.batch_code, "source": batch.data_source_type}
    ]
    if latest_comp:
        citations.append({"type": "comparison_run", "code": latest_comp.comparison_code})
    if latest_trend:
        citations.append({"type": "trend_run", "code": latest_trend.analysis_code})
    if latest_model:
        citations.append({"type": "model_version", "code": latest_model.model_code})

    # Synthesize grounded markdown report (no fake LLM phrasing)
    md_lines = [
        f"### RailGuard AI Advisory Research Dossier (`{wf_code}`)",
        "- **Provider:** `deterministic_local` (zero external LLM call; grounded DB facts only)",
        (
            f"- **Batch:** `{batch.batch_code}` "
            f"({len(specs)} virtual specimens, {len(obs)} observations)"
        ),
        f"- **Data Quality:** {miss_cnt} missing-value row(s), {dup_cnt} duplicate-flagged row(s)",
        "- **Comparisons:** "
        + (
            f"`{latest_comp.comparison_code}` ({latest_comp.algorithm})"
            if latest_comp
            else "None executed yet"
        ),
        "- **Trend Analysis:** "
        + (
            f"`{latest_trend.analysis_code}` — "
            f"{trend_summary.get('accelerating_tracks', 0)} accelerating, "
            f"{trend_summary.get('total_change_events', 0)} change events"
            if latest_trend
            else "None executed yet"
        ),
        "- **ML Forecast Model:** "
        + (
            f"`{latest_model.model_code}` ({latest_model.algorithm_name}, "
            f"status={model_metrics.get('status')}, validated_for_field_use=False)"
            if latest_model
            else "None trained yet"
        ),
        (
            f"- **Human Review Gate:** {len(pending_reviews)} "
            "pending record(s) awaiting qualified reviewer."
        ),
        "",
        (
            "> **ADVISORY ONLY:** Synthetic demonstration workflow. "
            "Requires human engineering approval."
        ),
    ]

    wf = AgentWorkflowRun(
        workflow_code=wf_code,
        dataset_batch_id=batch.id,
        division_scope=scope_label,
        provider_mode="deterministic_local",
        objective=payload.objective.strip(),
        approval_status="AWAITING_HUMAN_APPROVAL",
        summary_markdown="\n".join(md_lines),
        citations_json=citations,
        data_source_type=batch.data_source_type,
        created_by_user_id=user.id,
    )
    db.add(wf)
    db.flush()

    steps_spec: list[tuple[str, str, str, str, dict[str, Any]]] = [
        (
            "Data Validation Agent",
            "read:datasets,observations",
            "WARNING" if (dup_cnt or miss_cnt) else "COMPLETED",
            f"Inspected {len(obs)} synthetic rows across {len(specs)} virtual specimens; "
            f"flagged {miss_cnt} missing-value and {dup_cnt} duplicate-candidate rows.",
            {"observations": len(obs), "missing_rows": miss_cnt, "duplicate_rows": dup_cnt},
        ),
        (
            "Historical Comparison Agent",
            "read:comparisons",
            "COMPLETED" if latest_comp else "SKIPPED",
            (
                f"Reviewed {latest_comp.comparison_code} ({latest_comp.algorithm}) with "
                f"summary={latest_comp.summary_json}."
                if latest_comp
                else "No comparison run found for this batch yet."
            ),
            {"comparison_code": latest_comp.comparison_code if latest_comp else None},
        ),
        (
            "Prediction Analysis Agent",
            "read:model_versions,predictions",
            "COMPLETED" if latest_model else "SKIPPED",
            (
                f"Reviewed {latest_model.model_code} (best={latest_model.algorithm_name}, "
                f"status={model_metrics.get('status')}, field_validated=False)."
                if latest_model
                else "No trained Phase 10 model found for this batch yet."
            ),
            {"model_code": latest_model.model_code if latest_model else None},
        ),
        (
            "Digital Twin Research Agent",
            "read:specimens,zones",
            "COMPLETED",
            f"Mapped {len(specs)} virtual rail/weld specimens across zones {zones}.",
            {"specimen_count": len(specs), "zones": zones},
        ),
        (
            "Uncertainty Assessment Agent",
            "read:trends,model_intervals",
            "WARNING"
            if (trend_summary.get("insufficient_data_tracks", 0) or not latest_model)
            else "COMPLETED",
            (
                "Insufficient-history trend tracks: "
                f"{trend_summary.get('insufficient_data_tracks', 0)}; "
                "model validation status: strictly unvalidated synthetic demo."
            ),
            {
                "insufficient_data_tracks": trend_summary.get("insufficient_data_tracks", 0),
                "has_conformal_intervals": latest_model is not None,
            },
        ),
        (
            "Human Review Coordination Agent",
            "read:human_reviews",
            "WARNING" if pending_reviews else "COMPLETED",
            f"Gate active (AWAITING_HUMAN_APPROVAL). {len(pending_reviews)} item(s) in queue; "
            "no autonomous maintenance or control action permitted.",
            {"pending_reviews": len(pending_reviews), "autonomous_action_blocked": True},
        ),
        (
            "Technical Reporting Agent",
            "write:agent_dossier_draft",
            "COMPLETED",
            (
                f"Generated grounded advisory dossier {wf_code} "
                f"with {len(citations)} traceable citation(s)."
            ),
            {"citation_count": len(citations), "provider_mode": "deterministic_local"},
        ),
    ]

    for idx, (name, scope, st, summary, data) in enumerate(steps_spec, start=1):
        db.add(
            AgentStepLog(
                workflow_run_id=wf.id,
                step_order=idx,
                agent_name=name,
                tool_scope=scope,
                status=st,
                output_summary=summary,
                output_json=data,
            )
        )
    db.flush()

    append_audit_event(
        db,
        action="agents.workflow_executed",
        resource_type="agent_workflow_run",
        resource_id=wf.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={
            "workflow_code": wf_code,
            "provider": "deterministic_local",
            "batch": batch.batch_code,
        },
        commit=True,
    )
    return _serialize_workflow(db, wf)


@router.get("/workflows")
def list_agent_workflows(user: ReadAgentDep, db: DbDep) -> list[dict[str, Any]]:
    allowed = _allowed_divisions(user)
    rows = (
        db.execute(select(AgentWorkflowRun).order_by(AgentWorkflowRun.created_at.desc()).limit(25))
        .scalars()
        .all()
    )
    return [
        _serialize_workflow(db, wf)
        for wf in rows
        if allowed is None or wf.division_scope in allowed
    ]


@router.post("/workflows/{workflow_id}/approve")
def decide_agent_workflow(
    workflow_id: str,
    payload: ApproveWorkflowRequest,
    request: Request,
    user: ApproveAgentDep,
    db: DbDep,
) -> dict[str, Any]:
    """Mandatory human approval gate before an advisory workflow is acknowledged."""
    wf = db.execute(
        select(AgentWorkflowRun).where(AgentWorkflowRun.id == workflow_id)
    ).scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found.")
    allowed = _allowed_divisions(user)
    if allowed is not None and wf.division_scope not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to review workflows in this division scope.",
        )

    wf.approval_status = payload.decision
    wf.review_rationale = payload.rationale.strip()
    wf.reviewed_by_user_id = user.id
    wf.reviewed_at = utc_now()
    db.flush()

    append_audit_event(
        db,
        action="agents.workflow_reviewed",
        resource_type="agent_workflow_run",
        resource_id=wf.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        details={"workflow_code": wf.workflow_code, "approval_status": wf.approval_status},
        commit=True,
    )
    return _serialize_workflow(db, wf)
