import { useEffect, useMemo, useState } from "react";

import {
  ApiError,
  approveAgentWorkflow,
  fetchAgentWorkflows,
  fetchDatasets,
  runAgentWorkflow,
} from "../api";
import type { AgentStepItem, AgentWorkflowItem, DatasetBatch, UserProfile } from "../types";
import {
  BrainIcon,
  CompareIcon,
  CubeIcon,
  DatabaseIcon,
  ReportIcon,
  ShieldIcon,
  UsersIcon,
} from "./Icons";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface AgentsViewProps {
  user: UserProfile;
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
}

const STEP_TONE: Record<string, "mint" | "amber" | "slate" | "rose"> = {
  COMPLETED: "mint",
  WARNING: "amber",
  SKIPPED: "slate",
  ERROR: "rose",
};

const NODE_STYLE: Record<
  number,
  {
    bg: string;
    border: string;
    text: string;
    stroke: string;
    x: number;
    y: number;
  }
> = {
  1: { bg: "#eff6ff", border: "#93c5fd", text: "#1e40af", stroke: "#60a5fa", x: 165, y: 74 },
  2: { bg: "#f0f9ff", border: "#7dd3fc", text: "#075985", stroke: "#38bdf8", x: 430, y: 50 },
  3: { bg: "#f5f3ff", border: "#c4b5fd", text: "#5b21b6", stroke: "#8b5cf6", x: 695, y: 74 },
  4: { bg: "#ecfdf5", border: "#6ee7b7", text: "#065f46", stroke: "#10b981", x: 748, y: 205 },
  5: { bg: "#fffbeb", border: "#fcd34d", text: "#92400e", stroke: "#f59e0b", x: 605, y: 318 },
  6: { bg: "#fff1f2", border: "#fda4af", text: "#9f1239", stroke: "#fb7185", x: 255, y: 318 },
  7: { bg: "#f0fdfa", border: "#5eead4", text: "#115e59", stroke: "#14b8a6", x: 112, y: 205 },
};

function renderAgentIcon(stepOrder: number, cls = "h-4 w-4") {
  if (stepOrder === 1) return <DatabaseIcon className={cls} />;
  if (stepOrder === 2) return <CompareIcon className={cls} />;
  if (stepOrder === 3) return <BrainIcon className={cls} />;
  if (stepOrder === 4) return <CubeIcon className={cls} />;
  if (stepOrder === 5) return <ShieldIcon className={cls} />;
  if (stepOrder === 6) return <UsersIcon className={cls} />;
  return <ReportIcon className={cls} />;
}

export function AgentsView({
  user,
  initialBatchId = null,
  onBatchChange,
}: AgentsViewProps) {
  const canApprove = user.permissions.includes("review:write");
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [objective, setObjective] = useState(
    "Synthesize advisory research summary across QA, comparisons, trends, and uncertainty.",
  );
  const [workflows, setWorkflows] = useState<AgentWorkflowItem[]>([]);
  const [active, setActive] = useState<AgentWorkflowItem | null>(null);
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchDatasets(), fetchAgentWorkflows()])
      .then(([dsList, wfList]) => {
        setBatches(dsList);
        setWorkflows(wfList);
        const targetBatch =
          initialBatchId && dsList.some((b) => b.id === initialBatchId)
            ? initialBatchId
            : (dsList[0]?.id ?? "");
        setBatchId(targetBatch);
        const matchWf = wfList.find((w) => w.dataset_batch_id === targetBatch) ?? null;
        setActive(matchWf);
      })
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not load agent workflows."),
      );
  }, [initialBatchId]);

  const batchWorkflows = useMemo(
    () => (batchId ? workflows.filter((w) => w.dataset_batch_id === batchId) : workflows),
    [workflows, batchId],
  );
  const activeStep: AgentStepItem | null = useMemo(() => {
    if (!active) return null;
    return active.steps.find((s) => s.step_order === selectedStep) ?? active.steps[0] ?? null;
  }, [active, selectedStep]);

  async function handleRun() {
    if (!batchId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const wf = await runAgentWorkflow({ dataset_batch_id: batchId, objective });
      setActive(wf);
      setSelectedStep(1);
      setWorkflows((prev) => [wf, ...prev]);
      setNotice(`Executed deterministic 7-agent workflow ${wf.workflow_code} (0 external LLM calls).`);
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
      {/* Control Header */}
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="blue">DETERMINISTIC RULE-BASED WORKFLOW</StatusBadge>
              <StatusBadge tone="lavender">NO LLM · 0 PAID APIS</StatusBadge>
            </div>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Multi-Agent Research Orchestration Studio
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-rg-muted">
              Central AI Research Coordinator connected to seven bounded, read-only agents with
              traceable DB evidence references, conflict reconciliation, and a mandatory human
              approval gate.
            </p>
          </div>
          {batchWorkflows.length > 0 && (
            <select
              aria-label="Select workflow"
              value={active?.id ?? ""}
              onChange={(e) => {
                const found = batchWorkflows.find((w) => w.id === e.target.value) ?? null;
                setActive(found);
                setSelectedStep(1);
              }}
              className="rg-input !w-64 !py-2 !text-xs"
            >
              {batchWorkflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.workflow_code} · {w.approval_status.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <label className="block lg:col-span-4">
            <span className="text-xs font-semibold text-rg-muted">Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchId(nextId);
                // Prevent stale agent workflows from a different batch from appearing
                const matching = workflows.find((w) => w.dataset_batch_id === nextId) ?? null;
                setActive(matching);
                setSelectedStep(1);
                onBatchChange?.(nextId);
              }}
              className="rg-input mt-1"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block lg:col-span-6">
            <span className="text-xs font-semibold text-rg-muted">Research Objective</span>
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="rg-input mt-1"
            />
          </label>
          <div className="flex items-end lg:col-span-2">
            <button
              type="button"
              disabled={busy || !batchId}
              onClick={() => void handleRun()}
              className="rg-btn-primary w-full"
            >
              {busy ? "Running…" : "Run All 7"}
            </button>
          </div>
        </div>

        {error && (
          <AlertBanner tone="error" className="mt-3">
            {error}
          </AlertBanner>
        )}
        {notice && (
          <AlertBanner tone="success" className="mt-3">
            {notice}
          </AlertBanner>
        )}
      </GlassCard>

      {!active ? (
        <EmptyState
          title="No agent workflows executed yet"
          description="Select a synthetic batch and click Run All 7 to execute the deterministic hub-and-spoke research orchestration pipeline."
        />
      ) : (
        <>
          {/* Original Radial Hub-and-Spoke Graphical Multi-Agent Map */}
          <GlassCard>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-rg-ink">
                  Interconnected Multi-Agent Orchestration Map
                </h3>
                <p className="text-xs text-rg-muted">
                  Click any surrounding agent node to inspect its recorded execution details,
                  evidence references, and findings.
                </p>
              </div>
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

            <div className="mt-4 overflow-x-auto rounded-2xl border border-rg-blue/60 bg-gradient-to-br from-white via-rg-blue-soft/30 to-rg-lavender-soft/30 p-2">
              <div className="relative mx-auto h-[380px] w-[860px]">
                {/* Curved Cubic-Bézier Connections */}
                <svg
                  viewBox="0 0 860 380"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <defs>
                    <pattern id="rgAgentDots" width="28" height="28" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1" fill="#dbeafe" />
                    </pattern>
                  </defs>
                  <rect width="860" height="380" rx="14" fill="url(#rgAgentDots)" opacity="0.7" />
                  <circle
                    cx="430"
                    cy="195"
                    r="118"
                    fill="none"
                    stroke="#bfdbfe"
                    strokeWidth="1"
                    strokeDasharray="4 6"
                  />
                  {active.steps.map((s) => {
                    const pos = NODE_STYLE[s.step_order] ?? NODE_STYLE[1]!;
                    const cx = 430;
                    const cy = 195;
                    const mx = (cx + pos.x) / 2;
                    const my = (cy + pos.y) / 2 - (pos.y < cy ? 14 : -14);
                    const strokeColor =
                      s.status === "COMPLETED"
                        ? "#10b981"
                        : s.status === "WARNING"
                          ? "#f59e0b"
                          : s.status === "ERROR"
                            ? "#e11d48"
                            : "#94a3b8";
                    return (
                      <g key={s.step_order}>
                        <path
                          d={`M ${cx} ${cy} Q ${mx} ${my} ${pos.x} ${pos.y}`}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={selectedStep === s.step_order ? 3 : 2}
                          strokeDasharray={busy ? "6 5" : s.status === "SKIPPED" ? "4 5" : "none"}
                          opacity={selectedStep === s.step_order ? 0.95 : 0.65}
                        >
                          {busy && (
                            <animate
                              attributeName="stroke-dashoffset"
                              from="22"
                              to="0"
                              dur="1.1s"
                              repeatCount="indefinite"
                            />
                          )}
                        </path>
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={selectedStep === s.step_order ? 26 : 0}
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="1.8"
                          opacity="0.25"
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Central AI Research Coordinator Hub */}
                <div
                  className="rg-glass-strong absolute flex w-44 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-3xl border-2 border-rg-primary/40 px-4 py-3 text-center shadow-md"
                  style={{ left: "430px", top: "195px" }}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rg-primary text-white shadow-sm">
                    <ShieldIcon className="h-5 w-5" />
                  </div>
                  <p className="mt-1.5 text-xs font-extrabold text-rg-ink">
                    AI Research Coordinator
                  </p>
                  <p className="font-mono text-[10px] font-semibold text-rg-primary">
                    {active.workflow_code}
                  </p>
                  <span className="mt-1 rounded-full bg-rg-lavender px-2 py-0.5 text-[9.5px] font-bold text-rg-lavender-accent">
                    {busy ? "Orchestrating…" : "deterministic_local"}
                  </span>
                </div>

                {/* Seven Surrounding Agent Nodes */}
                {active.steps.map((s) => {
                  const st = NODE_STYLE[s.step_order] ?? NODE_STYLE[1]!;
                  const isSel = selectedStep === s.step_order;
                  const shortName = s.agent_name.replace(" Agent", "");
                  return (
                    <button
                      key={s.step_order}
                      type="button"
                      data-agent-node={s.agent_name}
                      data-agent-status={s.status}
                      onClick={() => setSelectedStep(s.step_order)}
                      style={{
                        left: `${st.x}px`,
                        top: `${st.y}px`,
                        backgroundColor: st.bg,
                        borderColor: isSel ? "#2563eb" : st.border,
                        color: st.text,
                      }}
                      className={`absolute flex w-36 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-2xl border px-2.5 py-2.5 text-center shadow-sm transition hover:scale-[1.03] ${
                        isSel ? "ring-2 ring-rg-blue shadow-md" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {renderAgentIcon(s.step_order, "h-4 w-4")}
                        <span className="text-[10px] font-extrabold">#{s.step_order}</span>
                      </div>
                      <span className="mt-1 text-[11px] font-bold leading-tight text-rg-ink">
                        {shortName}
                      </span>
                      <StatusBadge
                        tone={STEP_TONE[s.status] ?? "slate"}
                        className="mt-1.5 !px-2 !py-0 !text-[9px]"
                      >
                        {s.status}
                      </StatusBadge>
                    </button>
                  );
                })}
              </div>
            </div>
          </GlassCard>

          {/* Detail Panel + Execution Timeline + Human Review Gate */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {activeStep && (
                <GlassCard>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rg-blue bg-rg-blue-soft text-rg-primary">
                        {renderAgentIcon(activeStep.step_order, "h-5 w-5")}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-rg-ink">
                          {activeStep.agent_name}
                        </h3>
                        <code className="text-[11px] text-rg-muted">{activeStep.tool_scope}</code>
                      </div>
                    </div>
                    <StatusBadge tone={STEP_TONE[activeStep.status] ?? "slate"}>
                      {activeStep.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-rg-ink">
                    {activeStep.output_summary}
                  </p>
                  {Array.isArray(activeStep.output_json?.evidence_refs) &&
                    (activeStep.output_json.evidence_refs as string[]).length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-rg-muted">Evidence:</span>
                        {(activeStep.output_json.evidence_refs as string[]).map((ref, idx) => (
                          <span
                            key={idx}
                            className="rounded-lg border border-rg-blue/80 bg-rg-blue-soft/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-900"
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                </GlassCard>
              )}

              <GlassCard>
                <h3 className="text-sm font-bold text-rg-ink">Execution Timeline</h3>
                <ol className="mt-3 divide-y divide-slate-100 text-xs">
                  {active.steps.map((s) => (
                    <li
                      key={s.step_order}
                      onClick={() => setSelectedStep(s.step_order)}
                      className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-2.5 transition ${
                        selectedStep === s.step_order ? "bg-rg-blue-soft/60" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rg-blue text-[10px] font-bold text-blue-900">
                          {s.step_order}
                        </span>
                        <span className="font-semibold text-rg-ink">{s.agent_name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-rg-muted">
                          {s.executed_at.slice(11, 19)}Z
                        </span>
                        <StatusBadge tone={STEP_TONE[s.status] ?? "slate"}>{s.status}</StatusBadge>
                      </div>
                    </li>
                  ))}
                </ol>
              </GlassCard>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <GlassCard>
                <h3 className="text-sm font-bold text-rg-ink">Consolidated Research Summary</h3>
                <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-rg-canvas p-3.5 font-mono text-[11.5px] leading-relaxed text-rg-ink">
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
                <h3 className="text-sm font-bold text-rg-mint-accent">
                  Human Review &amp; Approval Gate
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-rg-ink">
                  {active.approval_status === "AWAITING_HUMAN_APPROVAL"
                    ? "Advisory output requires human acknowledgment before inclusion in review packages. Zero autonomous actions permitted."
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
        </>
      )}
    </div>
  );
}
export default AgentsView;
