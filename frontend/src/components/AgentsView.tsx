import { useEffect, useState } from "react";

import {
  ApiError,
  approveAgentWorkflow,
  fetchAgentWorkflows,
  fetchDatasets,
  runAgentWorkflow,
} from "../api";
import type { AgentWorkflowItem, DatasetBatch, UserProfile } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface AgentsViewProps {
  user: UserProfile;
}

const STEP_TONE: Record<string, "mint" | "amber" | "slate" | "rose"> = {
  COMPLETED: "mint",
  WARNING: "amber",
  SKIPPED: "slate",
  ERROR: "rose",
};

export function AgentsView({ user }: AgentsViewProps) {
  const canApprove = user.permissions.includes("review:write");
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [objective, setObjective] = useState(
    "Synthesize advisory research summary across QA, comparisons, trends, and uncertainty.",
  );
  const [workflows, setWorkflows] = useState<AgentWorkflowItem[]>([]);
  const [active, setActive] = useState<AgentWorkflowItem | null>(null);
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchDatasets(), fetchAgentWorkflows()])
      .then(([dsList, wfList]) => {
        setBatches(dsList);
        setWorkflows(wfList);
        if (dsList[0]) setBatchId(dsList[0].id);
        if (wfList[0]) setActive(wfList[0]);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load agent workflows."));
  }, []);

  async function handleRun() {
    if (!batchId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const wf = await runAgentWorkflow({ dataset_batch_id: batchId, objective });
      setActive(wf);
      setWorkflows((prev) => [wf, ...prev]);
      setNotice(`Executed bounded 7-agent advisory workflow ${wf.workflow_code} (deterministic_local).`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Workflow execution failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecision(decision: "APPROVED_ADVISORY" | "REJECTED") {
    if (!active) return;
    if (rationale.trim().length < 5) {
      setError("Enter a brief human review rationale (at least 5 characters).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await approveAgentWorkflow(active.id, decision, rationale.trim());
      setActive(updated);
      setWorkflows((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      setRationale("");
      setNotice(`Human approval gate recorded: ${decision}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Approval failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="blue">DETERMINISTIC RULE-BASED WORKFLOW</StatusBadge>
              <StatusBadge tone="lavender">NO LLM · 0 PAID APIS</StatusBadge>
            </div>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Bounded 7-Agent Research Orchestration
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Deterministic read-only research agents with structured DB evidence citations,
              cross-module conflict reconciliation, and mandatory human approval gates — distinct
              from LLM-based agents, with zero external API calls and zero autonomous railway control.
            </p>
          </div>
          {workflows.length > 0 && (
            <select
              aria-label="Select workflow"
              value={active?.id ?? ""}
              onChange={(e) => setActive(workflows.find((w) => w.id === e.target.value) ?? null)}
              className="rg-input !w-56 !py-1.5 !text-xs"
            >
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.workflow_code} · {w.approval_status}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="rg-input mt-1"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-semibold text-rg-muted">Research Objective</span>
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="rg-input mt-1"
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            disabled={busy || !batchId}
            onClick={() => void handleRun()}
            className="rg-btn-primary"
          >
            {busy ? "Orchestrating…" : "Run 7-Agent Workflow"}
          </button>
        </div>

        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success" className="mt-3">{notice}</AlertBanner>}
      </GlassCard>

      {!active ? (
        <EmptyState
          title="No agent workflows executed yet"
          description="Select a synthetic batch and click Run 7-Agent Workflow to execute Validation, Comparison, Prediction, Digital Twin, Uncertainty, Human Review Coordination, and Technical Reporting agents."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <GlassCard className="lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rg-ink">
                Agent Activity Log — {active.workflow_code}
              </h3>
              <StatusBadge
                tone={
                  active.approval_status === "APPROVED_ADVISORY"
                    ? "mint"
                    : active.approval_status === "REJECTED"
                      ? "rose"
                      : "amber"
                }
              >
                {active.approval_status.replace(/_/g, " ")}
              </StatusBadge>
            </div>

            <ol className="mt-4 space-y-2.5">
              {active.steps.map((s) => {
                const refs = Array.isArray(s.output_json?.evidence_refs)
                  ? (s.output_json.evidence_refs as string[])
                  : [];
                return (
                  <li
                    key={s.step_order}
                    className="rounded-2xl border border-slate-200/70 bg-white/85 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rg-blue/70 text-[10px] font-bold text-blue-900">
                          {s.step_order}
                        </span>
                        <span className="font-bold text-rg-ink">{s.agent_name}</span>
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-rg-muted">
                          {s.tool_scope}
                        </code>
                      </div>
                      <StatusBadge tone={STEP_TONE[s.status] ?? "slate"}>{s.status}</StatusBadge>
                    </div>
                    <p className="mt-1.5 text-rg-muted">{s.output_summary}</p>
                    {refs.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {refs.map((r, rIdx) => (
                          <span
                            key={rIdx}
                            className="rounded-md border border-rg-blue/70 bg-rg-blue-soft/60 px-1.5 py-0.5 font-mono text-[10px] text-blue-900"
                          >
                            ref:{r}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </GlassCard>

          <div className="space-y-4">
            <GlassCard>
              <h3 className="text-sm font-bold text-rg-ink">Grounded Research Dossier</h3>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-rg-canvas p-3 font-mono text-[11px] leading-relaxed text-rg-ink">
                {active.summary_markdown}
              </pre>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {active.citations_json.map((c, idx) => (
                  <StatusBadge key={idx} tone="lavender">
                    {c.type}: {c.code}
                  </StatusBadge>
                ))}
              </div>
            </GlassCard>

            <GlassCard variant="mint">
              <h3 className="text-xs font-bold text-rg-mint-accent">Human Approval Gate</h3>
              <p className="mt-1 text-[11px] text-rg-ink">
                {active.approval_status === "AWAITING_HUMAN_APPROVAL"
                  ? "Advisory output requires human acknowledgment before inclusion in review packages."
                  : `Reviewed rationale: ${active.review_rationale}`}
              </p>
              {canApprove && (
                <div className="mt-3 space-y-2">
                  <textarea
                    rows={2}
                    placeholder="Enter human approval or rejection rationale…"
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    className="rg-input text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDecision("APPROVED_ADVISORY")}
                      className="rg-btn-primary flex-1 !py-2 !text-xs"
                    >
                      Approve Advisory
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDecision("REJECTED")}
                      className="rg-btn-danger flex-1"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
export default AgentsView;
