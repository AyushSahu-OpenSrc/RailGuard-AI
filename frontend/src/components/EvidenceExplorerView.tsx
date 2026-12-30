import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ApiError,
  fetchAgentWorkflows,
  fetchComparisons,
  fetchDatasets,
  fetchHumanReviews,
  fetchModelVersions,
  fetchTrendRuns,
  fetchTwinSpecimens,
} from "../api";
import type {
  AgentWorkflowItem,
  AppView,
  ComparisonSummary,
  DatasetBatch,
  HumanReviewItem,
  ModelVersionItem,
  TrendRunSummary,
  TwinSpecimenItem,
} from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge, TabBar } from "./ui";

interface EvidenceExplorerViewProps {
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
  onNavigate?: (view: AppView) => void;
  onOpenTwinSpecimen?: (
    specimenId: string,
    batchId: string,
    specimenCode: string,
    stepIdx: number,
  ) => void;
}

type ExplorerTab = "lineage" | "traceability" | "replay";

interface TraceRow {
  id: string;
  requirement: string;
  status: "IMPLEMENTED" | "EXPERIMENTAL" | "EXTERNAL_GAP";
  module: string;
  targetView?: AppView;
  evidence: string;
  limitation: string;
}

const PS07_TRACEABILITY: TraceRow[] = [
  {
    id: "PS07-01",
    requirement: "Historical USFD observations management",
    status: "IMPLEMENTED",
    module: "Datasets & Inspection History",
    targetView: "history",
    evidence: "SQLAlchemy schema + Alembic migrations 0001–0007, CSV/XLSX/JSON validated import, NULL preservation.",
    limitation: "Synthetic dimensionless fixtures only; no authorized Indian Railways USFD feed.",
  },
  {
    id: "PS07-02",
    requirement: "Successive inspection comparison",
    status: "IMPLEMENTED",
    module: "Run Comparison",
    targetView: "comparisons",
    evidence: "Exact, Greedy Proximity, and Optimal Hungarian linkage with AMBIGUOUS flagging and human review.",
    limitation: "Synthetic chainage tolerances are illustrative, not calibrated track-geometry specs.",
  },
  {
    id: "PS07-03",
    requirement: "Virtual rail and weld identification",
    status: "IMPLEMENTED",
    module: "Track Hierarchy & Asset Registry",
    targetView: "assets",
    evidence: "Hierarchical virtual divisions/sections, unique rail/weld IDs, lifecycle status, RBAC/ABAC scoping.",
    limitation: "Fictional virtual coordinates only to protect operational railway location confidentiality.",
  },
  {
    id: "PS07-04",
    requirement: "Synthetic observation evolution",
    status: "IMPLEMENTED",
    module: "Growth Trends & Research Replay",
    targetView: "trends",
    evidence: "Theil-Sen slope, Mann-Kendall significance, two-sided CUSUM shift detection, cycle-by-cycle replay.",
    limitation: "5 fictional growth patterns; real flaw mechanics (RCF, weld fatigue) require field data.",
  },
  {
    id: "PS07-05",
    requirement: "Research forecasting & uncertainty",
    status: "EXPERIMENTAL",
    module: "ML Predictions & Model Card",
    targetView: "predictions",
    evidence: "5× repeated asset-grouped splits, validation-only selection, Naive/Linear/RF/GB, 90% conformal intervals.",
    limitation: "GradientBoosting replaces XGBoost (ADR-0002). Not validated for real-world predictive accuracy.",
  },
  {
    id: "PS07-06",
    requirement: "Data provenance & integrity",
    status: "IMPLEMENTED",
    module: "Provenance & Audit Log",
    targetView: "datasets",
    evidence: "Batch seed, generator version, SHA-256 payload hashes, hash-chained tamper-evident audit log.",
    limitation: "External immutable WORM/SIEM archival not provisioned on free tier.",
  },
  {
    id: "PS07-07",
    requirement: "Maintenance history representation",
    status: "IMPLEMENTED",
    module: "Asset Registry Profiles",
    targetView: "assets",
    evidence: "Maintenance history records linked to virtual rail and weld assets with RBAC-protected creation.",
    limitation: "Demo maintenance events only; no CMMS/TMS live integration.",
  },
  {
    id: "PS07-08",
    requirement: "Synthetic exposure history (GMT proxy)",
    status: "EXPERIMENTAL",
    module: "Synthetic Generator Fixtures",
    targetView: "datasets",
    evidence: "Successive run timestamps and synthetic cycle indices represent elapsed inspection exposure.",
    limitation: "Real Gross Million Tonnes (GMT), axle load, speed, and curvature data are external inputs.",
  },
  {
    id: "PS07-09",
    requirement: "Human-reviewed research findings",
    status: "IMPLEMENTED",
    module: "AI Agents & Reports Console",
    targetView: "agents",
    evidence: "7 deterministic_local read-only agents with conflict reconciliation, human approval gate, and PDF export.",
    limitation: "No external LLM or autonomous infrastructure action; demo review is not certification.",
  },
  {
    id: "PS07-10",
    requirement: "Remaining service life (RSL) research",
    status: "EXTERNAL_GAP",
    module: "ML Research Limitations",
    targetView: "predictions",
    evidence: "Forecast horizon (+1/+2/+3 cycles) explicitly labeled unvalidated research projection with 90% CI.",
    limitation: "Certified RSL requires authorized field GMT/USFD datasets, metallurgy, and independent RDSO review.",
  },
];

const STATUS_BADGE: Record<TraceRow["status"], { tone: "mint" | "blue" | "amber"; label: string }> = {
  IMPLEMENTED: { tone: "mint", label: "Implemented" },
  EXPERIMENTAL: { tone: "blue", label: "Experimental" },
  EXTERNAL_GAP: { tone: "amber", label: "External Gap" },
};

export function EvidenceExplorerView({
  initialBatchId = null,
  onBatchChange,
  onNavigate,
  onOpenTwinSpecimen,
}: EvidenceExplorerViewProps) {
  const [tab, setTab] = useState<ExplorerTab>("lineage");
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [comparisons, setComparisons] = useState<ComparisonSummary[]>([]);
  const [trends, setTrends] = useState<TrendRunSummary[]>([]);
  const [models, setModels] = useState<ModelVersionItem[]>([]);
  const [workflows, setWorkflows] = useState<AgentWorkflowItem[]>([]);
  const [reviews, setReviews] = useState<HumanReviewItem[]>([]);
  const [specimens, setSpecimens] = useState<TwinSpecimenItem[]>([]);
  const [selectedSpecId, setSelectedSpecId] = useState("");
  const [replayIdx, setReplayIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [traceFilter, setTraceFilter] = useState<"ALL" | TraceRow["status"]>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ds, cmp, trd, mdl, wf, rev] = await Promise.all([
        fetchDatasets(),
        fetchComparisons(),
        fetchTrendRuns(),
        fetchModelVersions(),
        fetchAgentWorkflows(),
        fetchHumanReviews(),
      ]);
      setBatches(ds);
      setComparisons(cmp);
      setTrends(trd);
      setModels(mdl);
      setWorkflows(wf);
      setReviews(rev);
      if (initialBatchId && ds.some((b) => b.id === initialBatchId)) {
        setBatchId(initialBatchId);
      } else if (ds[0]) {
        setBatchId((prev) => (prev && ds.some((b) => b.id === prev) ? prev : ds[0]!.id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load research evidence.");
    } finally {
      setLoading(false);
    }
  }, [initialBatchId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!batchId) return;
    fetchTwinSpecimens(batchId)
      .then((res) => {
        setSpecimens(res.specimens);
        if (res.specimens[0]) {
          setSelectedSpecId(res.specimens[0].id);
          setReplayIdx(0);
        } else {
          setSelectedSpecId("");
        }
      })
      .catch(() => setSpecimens([]));
  }, [batchId]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === batchId) ?? null,
    [batches, batchId],
  );
  const batchComparisons = useMemo(
    () => comparisons.filter((c) => c.dataset_batch_id === batchId),
    [comparisons, batchId],
  );
  const batchTrends = useMemo(
    () => trends.filter((t) => t.dataset_batch_id === batchId),
    [trends, batchId],
  );
  const batchModels = useMemo(
    () => models.filter((m) => m.training_batch_id === batchId),
    [models, batchId],
  );
  const batchWorkflows = useMemo(
    () => workflows.filter((w) => w.dataset_batch_id === batchId),
    [workflows, batchId],
  );

  const specimen = useMemo(
    () => specimens.find((s) => s.id === selectedSpecId) ?? specimens[0] ?? null,
    [specimens, selectedSpecId],
  );
  const maxIdx = Math.max(0, (specimen?.timeline.length ?? 1) - 1);
  const currentPt = specimen?.timeline[Math.min(replayIdx, maxIdx)] ?? null;
  const baselinePt = specimen?.timeline[0] ?? null;

  useEffect(() => {
    if (!isPlaying || tab !== "replay" || !specimen || specimen.timeline.length <= 1) return;
    const t = window.setInterval(() => {
      setReplayIdx((prev) => (prev + 1) % specimen.timeline.length);
    }, 900);
    return () => window.clearInterval(t);
  }, [isPlaying, tab, specimen]);

  const filteredTrace = useMemo(
    () => (traceFilter === "ALL" ? PS07_TRACEABILITY : PS07_TRACEABILITY.filter((r) => r.status === traceFilter)),
    [traceFilter],
  );
  const traceCounts = useMemo(
    () => ({
      implemented: PS07_TRACEABILITY.filter((r) => r.status === "IMPLEMENTED").length,
      experimental: PS07_TRACEABILITY.filter((r) => r.status === "EXPERIMENTAL").length,
      external: PS07_TRACEABILITY.filter((r) => r.status === "EXTERNAL_GAP").length,
    }),
    [],
  );

  return (
    <div className="space-y-5" data-judge-target="evidence_explorer">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="lavender">TRACEABILITY · PROVENANCE · INTERACTIVE REPLAY</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Research Evidence Explorer &amp; PS 07 Traceability
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Trace any synthetic finding back to its source batch, comparison run, trend model,
              deterministic agent references, and human-review status.
            </p>
          </div>
          <label className="block min-w-[240px]">
            <span className="text-[11px] font-semibold text-rg-muted">Active Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => {
                const next = e.target.value;
                setBatchId(next);
                setSelectedSpecId("");
                setReplayIdx(0);
                setIsPlaying(false);
                onBatchChange?.(next);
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
        </div>

        <div className="mt-4">
          <TabBar
            tabs={[
              { id: "lineage", label: "Evidence Lineage" },
              { id: "traceability", label: "PS 07 Traceability (10)" },
              { id: "replay", label: "Research Replay" },
            ]}
            activeId={tab}
            onChange={(id) => {
              setIsPlaying(false);
              setTab(id as ExplorerTab);
            }}
          />
        </div>
        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
      </GlassCard>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rg-glass h-36 animate-pulse rounded-3xl p-5" />
          ))}
        </div>
      ) : tab === "lineage" ? (
        !activeBatch ? (
          <EmptyState
            title="No dataset batch selected"
            description="Generate a synthetic dataset batch to inspect end-to-end research evidence lineage."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="mint">1. Provenance</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("datasets")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-rg-ink">{activeBatch.batch_code}</p>
                <p className="mt-1 text-xs text-rg-muted">
                  Seed: <span className="font-mono font-semibold text-rg-ink">{activeBatch.random_seed}</span> · Schema {activeBatch.schema_version}
                </p>
                <p className="mt-0.5 text-[11px] text-rg-muted">
                  Source: {activeBatch.data_source_type} · Missing/duplicate rows preserved as flagged.
                </p>
              </GlassCard>

              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="blue">2. Comparison</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("comparisons")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-rg-ink">
                  {batchComparisons[0]?.comparison_code ?? "No comparison run yet"}
                </p>
                <p className="mt-1 text-xs text-rg-muted">
                  {batchComparisons[0]
                    ? `${batchComparisons[0].algorithm} · Matched ${batchComparisons[0].summary_json.matched ?? 0} · Ambig. ${batchComparisons[0].summary_json.ambiguous ?? 0}`
                    : "Run comparison in Inspection Comparison for this batch."}
                </p>
              </GlassCard>

              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="lavender">3. Growth Trends</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("trends")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-rg-ink">
                  {batchTrends[0]?.analysis_code ?? "No trend run yet"}
                </p>
                <p className="mt-1 text-xs text-rg-muted">
                  {batchTrends[0]
                    ? `${Number(batchTrends[0].summary_json.total_tracks ?? 0)} tracks · ${Number(batchTrends[0].summary_json.accelerating ?? batchTrends[0].summary_json.accelerating_tracks ?? 0)} accelerating · ${Number(batchTrends[0].summary_json.change_events ?? batchTrends[0].summary_json.total_change_events ?? 0)} shifts`
                    : "Run statistical trend analysis for this batch."}
                </p>
              </GlassCard>

              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="amber">4. Model &amp; CI</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("predictions")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-rg-ink">
                  {batchModels[0]?.model_code ?? "No trained model yet"}
                </p>
                <p className="mt-1 text-xs text-rg-muted">
                  {batchModels[0]
                    ? (() => {
                        const best = batchModels[0].metrics_json.models.find(
                          (x) => x.model_name === batchModels[0]?.metrics_json.best_model_name,
                        );
                        return `${batchModels[0].algorithm_name} · Test RMSE ${best?.test_rmse?.toFixed(2) ?? "—"} · 90% residual-quantile CI`;
                      })()
                    : "Train & evaluate forecasting models for this batch."}
                </p>
              </GlassCard>

              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="blue">5. Agent Evidence</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("agents")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-rg-ink">
                  {batchWorkflows[0]?.workflow_code ?? "No workflow yet"}
                </p>
                <p className="mt-1 text-xs text-rg-muted">
                  {batchWorkflows[0]
                    ? `${batchWorkflows[0].steps.length}/7 agents · ${batchWorkflows[0].approval_status} · deterministic_local`
                    : "Run the 7 deterministic advisory agents for this batch."}
                </p>
              </GlassCard>

              <GlassCard>
                <div className="flex items-center justify-between">
                  <StatusBadge tone="mint">6. Human Reviews</StatusBadge>
                  {onNavigate && (
                    <button type="button" onClick={() => onNavigate("reports")} className="text-[11px] font-semibold text-rg-primary hover:underline">
                      Open →
                    </button>
                  )}
                </div>
                <p className="mt-2 text-sm font-bold text-rg-ink">{reviews.length} total review record(s)</p>
                <p className="mt-1 text-xs text-rg-muted">
                  Demo human acknowledgment records only — never engineering certification.
                </p>
              </GlassCard>
            </div>

            {batchWorkflows[0] && (
              <GlassCard>
                <h3 className="text-sm font-bold text-rg-ink">
                  Agent Evidence Reference Chain ({batchWorkflows[0].workflow_code})
                </h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {batchWorkflows[0].steps.map((s) => (
                    <div
                      key={s.step_order}
                      className="rounded-xl border border-slate-200/80 bg-white/85 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-rg-ink">#{s.step_order} {s.agent_name.replace(" Agent", "")}</span>
                        <StatusBadge
                          tone={s.status === "COMPLETED" ? "mint" : s.status === "WARNING" ? "amber" : "slate"}
                          className="!px-1.5 !py-0 !text-[10px]"
                        >
                          {s.status}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-rg-muted">{s.output_summary}</p>
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}
          </div>
        )
      ) : tab === "traceability" ? (
        <GlassCard>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <StatusBadge tone="mint">Implemented: {traceCounts.implemented}</StatusBadge>
              <StatusBadge tone="blue">Experimental: {traceCounts.experimental}</StatusBadge>
              <StatusBadge tone="amber">External Gap: {traceCounts.external}</StatusBadge>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "IMPLEMENTED", "EXPERIMENTAL", "EXTERNAL_GAP"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTraceFilter(f)}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold transition ${
                    traceFilter === f
                      ? "bg-rg-primary text-white"
                      : "border border-slate-200 bg-white/90 text-rg-muted hover:text-rg-ink"
                  }`}
                >
                  {f === "ALL" ? "All (10)" : f.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">PS 07 Requirement</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Implemented Evidence</th>
                  <th className="py-2 pr-3">External Gap / Limit</th>
                  <th className="py-2 text-right">Module</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTrace.map((row) => {
                  const badge = STATUS_BADGE[row.status];
                  return (
                    <tr key={row.id} className="align-top hover:bg-rg-blue-soft/30">
                      <td className="py-2.5 pr-3 font-mono font-bold text-rg-ink">{row.id}</td>
                      <td className="py-2.5 pr-3 font-semibold text-rg-ink">{row.requirement}</td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                      </td>
                      <td className="py-2.5 pr-3 text-rg-muted">{row.evidence}</td>
                      <td className="py-2.5 pr-3 text-rg-muted">{row.limitation}</td>
                      <td className="py-2.5 text-right">
                        {row.targetView && onNavigate && (
                          <button
                            type="button"
                            onClick={() => onNavigate(row.targetView!)}
                            className="whitespace-nowrap font-semibold text-rg-primary hover:underline"
                          >
                            {row.module} →
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </GlassCard>
      ) : !specimen ? (
        <EmptyState
          title="No virtual specimens for replay"
          description="Select a dataset batch with synthetic inspection runs to launch Research Replay."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <GlassCard className="lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-rg-ink">
                  Synchronized Cycle-by-Cycle Replay
                </h3>
                <p className="text-xs text-rg-muted">
                  Animate synthetic observation progression and inspect exact values at each cycle.
                </p>
              </div>
              <label className="min-w-[200px]">
                <select
                  aria-label="Replay virtual specimen"
                  value={selectedSpecId}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setSelectedSpecId(e.target.value);
                    setReplayIdx(0);
                  }}
                  className="rg-input !py-1.5 !text-xs"
                >
                  {specimens.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.specimen_code}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 rounded-2xl border border-rg-blue/60 bg-rg-canvas p-4">
              <svg viewBox="0 0 600 180" className="h-44 w-full" role="img" aria-label="Research replay progression chart">
                <line x1="40" y1="150" x2="570" y2="150" stroke="#cbd5e1" strokeWidth="1.5" />
                <line x1="40" y1="20" x2="40" y2="150" stroke="#cbd5e1" strokeWidth="1.5" />
                <polyline
                  fill="none"
                  stroke="#93c5fd"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  points={specimen.timeline
                    .map((pt, i) => {
                      const x = 48 + (i / Math.max(1, maxIdx)) * 510;
                      const y = 144 - Math.min(100, Math.max(0, pt.size_index)) * 1.15;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ")}
                />
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  points={specimen.timeline
                    .slice(0, replayIdx + 1)
                    .map((pt, i) => {
                      const x = 48 + (i / Math.max(1, maxIdx)) * 510;
                      const y = 144 - Math.min(100, Math.max(0, pt.size_index)) * 1.15;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ")}
                />
                {specimen.timeline.slice(0, replayIdx + 1).map((pt, i) => {
                  const x = 48 + (i / Math.max(1, maxIdx)) * 510;
                  const y = 144 - Math.min(100, Math.max(0, pt.size_index)) * 1.15;
                  return (
                    <circle
                      key={pt.run_code}
                      cx={x}
                      cy={y}
                      r={i === replayIdx ? 6.5 : 4}
                      fill={i === replayIdx ? "#6d28d9" : "#2563eb"}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  );
                })}
              </svg>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="rg-btn-primary !px-4 !py-1.5 !text-xs"
              >
                {isPlaying ? "Pause Replay" : "Play Replay"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setReplayIdx(0);
                }}
                className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
              >
                Reset
              </button>
              <input
                type="range"
                aria-label="Replay cycle slider"
                min={0}
                max={maxIdx}
                value={Math.min(replayIdx, maxIdx)}
                onChange={(e) => {
                  setIsPlaying(false);
                  setReplayIdx(Number(e.target.value));
                }}
                className="min-w-[160px] flex-1 accent-blue-600"
              />
              <span className="font-mono text-xs font-bold text-rg-primary">
                Cycle {replayIdx + 1} / {specimen.timeline.length}
              </span>
            </div>
          </GlassCard>

          <GlassCard>
            <h3 className="text-sm font-bold text-rg-ink">Active Replay Snapshot</h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-rg-muted">Specimen</dt>
                <dd className="font-mono font-bold text-rg-ink">{specimen.specimen_code}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-rg-muted">Run Code</dt>
                <dd className="font-mono font-semibold text-rg-ink">{currentPt?.run_code ?? "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-rg-muted">Size Index (dim.)</dt>
                <dd className="font-mono font-bold text-rg-primary">
                  {currentPt?.size_index.toFixed(2) ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-rg-muted">Delta vs Baseline</dt>
                <dd className="font-mono font-semibold text-rg-ink">
                  {currentPt && baselinePt
                    ? `${currentPt.size_index - baselinePt.size_index >= 0 ? "+" : ""}${(
                        currentPt.size_index - baselinePt.size_index
                      ).toFixed(2)} idx`
                    : "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-rg-muted">Zone / Severity</dt>
                <dd>
                  <StatusBadge tone="blue">
                    {currentPt?.zone_label ?? "—"} · {currentPt?.severity_label ?? "—"}
                  </StatusBadge>
                </dd>
              </div>
            </dl>
            {onOpenTwinSpecimen && (
              <button
                type="button"
                onClick={() =>
                  onOpenTwinSpecimen(specimen.id, batchId, specimen.specimen_code, replayIdx)
                }
                className="rg-btn-primary mt-5 w-full !py-2 !text-xs"
              >
                Open Cycle {replayIdx + 1} in Dual 3D Twin →
              </button>
            )}
          </GlassCard>
        </div>
      )}
    </div>
  );
}

export default EvidenceExplorerView;
