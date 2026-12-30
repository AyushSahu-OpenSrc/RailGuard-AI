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
        "llm_used": False,
        "external_api_calls": 0,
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
            "DETERMINISTIC RULE-BASED ADVISORY WORKFLOW (NO LLM / NO PAID API): "
            "Read-only research tools; no autonomous railway control. "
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

    # Cross-module deterministic conflict reconciliation
    conflicts: list[dict[str, str]] = []
    review_items: list[dict[str, str]] = []

    if dup_cnt or miss_cnt:
        conflicts.append(
            {
                "code": "QA_EXCLUSION_GAP",
                "severity": "MEDIUM",
                "summary": (
                    f"{miss_cnt} missing-value and {dup_cnt} duplicate-flagged rows exist in "
                    f"{batch.batch_code}; downstream ML excludes flagged rows rather than imputing."
                ),
                "evidence_ref": batch.batch_code,
            }
        )
        review_items.append(
            {
                "priority": "HIGH",
                "action": "Inspect flagged missing/duplicate observations in Dataset Quality.",
                "evidence_ref": batch.batch_code,
            }
        )

    if latest_model and model_metrics.get("val_vs_test_winner_match") is False:
        conflicts.append(
            {
                "code": "VAL_TEST_RANK_DIVERGENCE",
                "severity": "MEDIUM",
                "summary": (
                    f"Validation-selected model ({latest_model.algorithm_name}) differs from "
                    f"held-out test leader ({model_metrics.get('test_leader_name')}) — expected "
                    "small-sample variance; do not re-select on test data."
                ),
                "evidence_ref": latest_model.model_code,
            }
        )
        review_items.append(
            {
                "priority": "MEDIUM",
                "action": "Run Medium/Large synthetic experiment with >=5 repeated splits.",
                "evidence_ref": latest_model.model_code,
            }
        )

    comp_summary = (latest_comp.summary_json or {}) if latest_comp else {}
    ambig_cnt = int(comp_summary.get("ambiguous_count", 0) or 0)
    unmatched_cnt = int(comp_summary.get("missing_count", 0) or 0) + int(
        comp_summary.get("new_count", 0) or 0
    )
    if latest_comp and (ambig_cnt > 0 or unmatched_cnt > 0):
        conflicts.append(
            {
                "code": "MATCHING_AMBIGUITY",
                "severity": "HIGH" if ambig_cnt > 0 else "LOW",
                "summary": (
                    f"Comparison {latest_comp.comparison_code} flagged {ambig_cnt} ambiguous "
                    f"and {unmatched_cnt} new/missing pairs requiring human adjudication."
                ),
                "evidence_ref": latest_comp.comparison_code,
            }
        )
        review_items.append(
            {
                "priority": "HIGH" if ambig_cnt > 0 else "LOW",
                "action": "Adjudicate ambiguous matches in Run Comparison queue.",
                "evidence_ref": latest_comp.comparison_code,
            }
        )

    accel_cnt = int(trend_summary.get("accelerating_tracks", 0) or 0)
    if accel_cnt > 0:
        review_items.append(
            {
                "priority": "HIGH",
                "action": (
                    f"Review {accel_cnt} synthetic accelerating track(s) in Trend Analysis "
                    "and 3D Digital Twin."
                ),
                "evidence_ref": latest_trend.analysis_code if latest_trend else batch.batch_code,
            }
        )

    if not review_items:
        review_items.append(
            {
                "priority": "LOW",
                "action": "Confirm synthetic provenance and approve advisory dossier.",
                "evidence_ref": wf_code,
            }
        )

    # Synthesize grounded markdown report (explicitly deterministic, non-LLM)
    md_lines = [
        f"### RailGuard AI Deterministic Advisory Dossier (`{wf_code}`)",
        (
            "- **Engine:** `deterministic_local` rule-based synthesis "
            "(`llm_used=False`, `0` paid APIs)"
        ),
        (
            f"- **Batch:** `{batch.batch_code}` "
            f"({len(specs)} virtual specimens, {len(obs)} observations)"
        ),
        f"- **Data Quality:** {miss_cnt} missing-value row(s), {dup_cnt} duplicate-flagged row(s)",
        "- **Comparisons:** "
        + (
            f"`{latest_comp.comparison_code}` ({latest_comp.algorithm}, ambig={ambig_cnt})"
            if latest_comp
            else "None executed yet"
        ),
        "- **Trend Analysis:** "
        + (
            f"`{latest_trend.analysis_code}` — "
            f"{accel_cnt} accelerating, "
            f"{trend_summary.get('total_change_events', 0)} change events"
            if latest_trend
            else "None executed yet"
        ),
        "- **ML Forecast Model:** "
        + (
            f"`{latest_model.model_code}` ({latest_model.algorithm_name}, "
            f"repeats={model_metrics.get('repeated_splits', 1)}, "
            f"status={model_metrics.get('status')}, validated_for_field_use=False)"
            if latest_model
            else "None trained yet"
        ),
        f"- **Conflict Reconciliation:** {len(conflicts)} cross-module tension(s) identified",
        *[
            f"  - [{c['severity']}] `{c['code']}` ({c['evidence_ref']}): {c['summary']}"
            for c in conflicts
        ],
        (
            f"- **Human Review Summary:** {len(review_items)} action item(s); "
            f"{len(pending_reviews)} DB review(s) pending."
        ),
        *[f"  - ({r['priority']}) {r['action']} [`{r['evidence_ref']}`]" for r in review_items],
        "",
        (
            "> **ADVISORY ONLY (NON-LLM):** Deterministic research workflow. "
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
            {
                "observations": len(obs),
                "missing_rows": miss_cnt,
                "duplicate_rows": dup_cnt,
                "evidence_refs": [batch.batch_code],
                "structured_findings": [
                    {
                        "code": "QA_COMPLETENESS",
                        "detail": f"{len(obs) - miss_cnt - dup_cnt}/{len(obs)} clean observations",
                    }
                ],
            },
        ),
        (
            "Historical Comparison Agent",
            "read:comparisons",
            "COMPLETED" if latest_comp else "SKIPPED",
            (
                f"Reviewed {latest_comp.comparison_code} ({latest_comp.algorithm}) with "
                f"ambiguous={ambig_cnt}, summary={latest_comp.summary_json}."
                if latest_comp
                else "No comparison run found for this batch yet."
            ),
            {
                "comparison_code": latest_comp.comparison_code if latest_comp else None,
                "evidence_refs": [latest_comp.comparison_code] if latest_comp else [],
                "structured_findings": [
                    {
                        "code": "SPATIAL_LINKAGE",
                        "detail": (
                            f"Algorithm={latest_comp.algorithm}, ambiguous={ambig_cnt}"
                            if latest_comp
                            else "Awaiting comparison run"
                        ),
                    }
                ],
            },
        ),
        (
            "Prediction Analysis Agent",
            "read:model_versions,predictions",
            "COMPLETED" if latest_model else "SKIPPED",
            (
                f"Reviewed {latest_model.model_code} (val-selected={latest_model.algorithm_name}, "
                f"repeats={model_metrics.get('repeated_splits', 1)}, "
                f"status={model_metrics.get('status')}, field_validated=False)."
                if latest_model
                else "No trained Phase 10 model found for this batch yet."
            ),
            {
                "model_code": latest_model.model_code if latest_model else None,
                "evidence_refs": [latest_model.model_code] if latest_model else [],
                "structured_findings": [
                    {
                        "code": "VALIDATION_SELECTION",
                        "detail": (
                            f"Best val={latest_model.algorithm_name}; "
                            f"test_leader={model_metrics.get('test_leader_name')}"
                            if latest_model
                            else "No model trained yet"
                        ),
                    }
                ],
            },
        ),
        (
            "Digital Twin Research Agent",
            "read:specimens,zones",
            "COMPLETED",
            f"Mapped {len(specs)} virtual rail/weld specimens across zones {zones}.",
            {
                "specimen_count": len(specs),
                "zones": zones,
                "evidence_refs": [s.specimen_code for s in specs[:4]],
                "structured_findings": [
                    {"code": "TWIN_COVERAGE", "detail": f"{len(specs)} virtual specimens mapped"}
                ],
            },
        ),
        (
            "Uncertainty Assessment Agent",
            "read:trends,model_intervals",
            "WARNING"
            if (
                trend_summary.get("insufficient_data_tracks", 0)
                or not latest_model
                or model_metrics.get("val_vs_test_winner_match") is False
            )
            else "COMPLETED",
            (
                "Insufficient-history trend tracks: "
                f"{trend_summary.get('insufficient_data_tracks', 0)}; "
                f"val/test agreement={model_metrics.get('val_vs_test_winner_match')}; "
                "validation status: strictly unvalidated synthetic demo."
            ),
            {
                "insufficient_data_tracks": trend_summary.get("insufficient_data_tracks", 0),
                "has_conformal_intervals": latest_model is not None,
                "val_vs_test_winner_match": model_metrics.get("val_vs_test_winner_match"),
                "evidence_refs": [
                    c["code"] for c in citations if c["type"] in ("trend_run", "model_version")
                ],
            },
        ),
        (
            "Human Review Coordination Agent",
            "read:human_reviews",
            "WARNING" if (pending_reviews or conflicts) else "COMPLETED",
            f"Reconciled {len(conflicts)} cross-module conflict(s) and prioritized "
            f"{len(review_items)} human review item(s); {len(pending_reviews)} DB item(s) pending.",
            {
                "pending_reviews": len(pending_reviews),
                "autonomous_action_blocked": True,
                "conflicts": conflicts,
                "human_review_summary": review_items,
                "evidence_refs": [c["evidence_ref"] for c in conflicts] or [wf_code],
            },
        ),
        (
            "Technical Reporting Agent",
            "write:agent_dossier_draft",
            "COMPLETED",
            (
                f"Generated deterministic non-LLM dossier {wf_code} "
                f"with {len(citations)} citation(s) and {len(conflicts)} reconciled note(s)."
            ),
            {
                "citation_count": len(citations),
                "provider_mode": "deterministic_local",
                "llm_used": False,
                "evidence_refs": [c["code"] for c in citations],
            },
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
