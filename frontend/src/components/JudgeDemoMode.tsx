import { useEffect, useState } from "react";

import {
  fetchAgentWorkflows,
  fetchComparisons,
  fetchDatasets,
  fetchModelVersions,
  fetchTrendRuns,
} from "../api";
import type { AppView } from "../types";
import { StatusBadge } from "./ui";

interface JudgeDemoModeProps {
  open: boolean;
  stepIdx: number;
  onStepChange: (idx: number) => void;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
  activeBatchId: string | null;
  activeBatchCode: string | null;
}

interface ScopedStats {
  batchCode: string | null;
  batchSeed: number | null;
  comparisonCount: number;
  comparisonCode: string | null;
  trendCode: string | null;
  acceleratingTracks: number | null;
  changeEvents: number | null;
  modelCode: string | null;
  algorithmName: string | null;
  testRmse: number | null;
  workflowCode: string | null;
  agentCount: number | null;
}

interface JudgeSlide {
  step: number;
  title: string;
  tag: string;
  headline: string;
  quickCue: string;
  detailCue: string;
  targetView: AppView;
  highlightSelector: string;
}

function buildJudgeSlides(stats: ScopedStats): JudgeSlide[] {
  return [
    {
      step: 1,
      title: "Railway Problem",
      tag: "PS 07",
      headline: "From Hidden Defect to Maintenance Decision",
      quickCue: "Overview of run-on-run USFD defect growth analysis.",
      detailCue: "Repeated Ultrasonic Flaw Detection logs must be tracked longitudinally across rails and welds without silently fabricating missing data.",
      targetView: "overview",
      highlightSelector: "main",
    },
    {
      step: 2,
      title: "Select Batch",
      tag: "Provenance",
      headline: stats.batchCode
        ? `${stats.batchCode} (Seed ${stats.batchSeed ?? "—"})`
        : "Reproducible Synthetic Inspection Batch",
      quickCue: "Verify synthetic provenance tag and SHA-256 batch hash.",
      detailCue: "Missing values remain NULL and duplicate observations are explicitly flagged for QA auditability.",
      targetView: "datasets",
      highlightSelector: "main",
    },
    {
      step: 3,
      title: "Locate Defect",
      tag: "History",
      headline: "Chronological USFD Observation Records",
      quickCue: "Trace individual virtual rail/weld specimens over time.",
      detailCue: "Every record links back to its authorized virtual track location, inspection run sequence, and dimensionless index values.",
      targetView: "history",
      highlightSelector: "main",
    },
    {
      step: 4,
      title: "Compare Runs",
      tag: "Matching",
      headline: stats.comparisonCode
        ? `${stats.comparisonCode} (${stats.comparisonCount} run(s))`
        : "Exact, Greedy & Optimal Hungarian Linkage",
      quickCue: "Link successive cycles; flag ambiguous proximity matches.",
      detailCue: "Competing candidates within tolerance are routed to human review rather than silently merged.",
      targetView: "comparisons",
      highlightSelector: "main",
    },
    {
      step: 5,
      title: "Defect Propagation",
      tag: "Trends",
      headline: stats.trendCode
        ? `${stats.trendCode} · ${stats.acceleratingTracks ?? 0} accel. · ${stats.changeEvents ?? 0} shifts`
        : "Theil-Sen Slope, Mann-Kendall & CUSUM",
      quickCue: "Identify accelerating growth tracks vs random noise.",
      detailCue: "Non-parametric trend tests resist outlier spikes common in short ultrasonic inspection sequences.",
      targetView: "trends",
      highlightSelector: "main",
    },
    {
      step: 6,
      title: "Dual 3D Replay",
      tag: "Dual 3D",
      headline: "Synchronized Baseline vs Selected 3D Twin",
      quickCue: "Drag either viewport to rotate both in sync; try Play.",
      detailCue: "Inspect metallic Vignoles rail/weld geometry with X-Ray, Cross-Section, adjustable playback speed (0.5×/1×/2×), and cycle handoff.",
      targetView: "digital_twin",
      highlightSelector: '[data-judge-target="digital_twin"]',
    },
    {
      step: 7,
      title: "Forecasting Model",
      tag: "ML Engine",
      headline: stats.modelCode
        ? `${stats.modelCode}: ${stats.algorithmName ?? ""} (RMSE ${stats.testRmse?.toFixed(2) ?? "—"})`
        : "5× Asset-Grouped ML Benchmarking",
      quickCue: "Compare Naive, Linear, Random Forest & Gradient Boosting.",
      detailCue: "Strict validation-only model selection prevents test leakage; independent test splits remain untouched.",
      targetView: "predictions",
      highlightSelector: "main",
    },
    {
      step: 8,
      title: "Uncertainty & Limits",
      tag: "Robustness",
      headline: "90% Conformal Intervals & Sensitivity Lab",
      quickCue: "Check Model Card & Robustness Lab (0–30% missingness).",
      detailCue: "Live backend sweeps measure missing observations, noise, outliers, duplicates, and chronological temporal holdout performance.",
      targetView: "predictions",
      highlightSelector: "main",
    },
    {
      step: 9,
      title: "AI Agent Findings",
      tag: "7 Agents",
      headline: stats.workflowCode
        ? `${stats.workflowCode} (${stats.agentCount ?? 7}/7 deterministic_local)`
        : "Seven-Agent Deterministic Evidence Review",
      quickCue: "Click each radial node to inspect DB evidence refs.",
      detailCue: "Zero paid APIs and zero hallucination risk — deterministic rules reconcile cross-module tensions for human review.",
      targetView: "agents",
      highlightSelector: "main",
    },
    {
      step: 10,
      title: "What-If Scenarios",
      tag: "Simulator",
      headline: "Hypothetical Maintenance Decision Simulator",
      quickCue: "Adjust traffic proxy, damping & threshold sliders.",
      detailCue: "Research-only scenario exploration comparing hypothetical threshold-crossing horizons and a prioritized review queue.",
      targetView: "simulator",
      highlightSelector: '[data-judge-target="simulator"]',
    },
    {
      step: 11,
      title: "Human Review",
      tag: "Traceability",
      headline: "Evidence Explorer & PS 07 Traceability",
      quickCue: "Trace batch lineage, filter 10 PS 07 items, or Replay.",
      detailCue: "Human acknowledgment is mandatory before any finding enters a report package. Demo reviews are not engineering certification.",
      targetView: "evidence",
      highlightSelector: '[data-judge-target="evidence_explorer"]',
    },
    {
      step: 12,
      title: "Evidence Report",
      tag: "PDF Export",
      headline: "Watermarked Unicode Vector-Charted PDF",
      quickCue: "Download PDF/CSV/JSON matching the selected batch.",
      detailCue: "Explicit batch_id filtering guarantees reports match the active dataset, model ID, and completed agent workflow.",
      targetView: "reports",
      highlightSelector: "main",
    },
  ];
}

export function JudgeDemoMode({
  open,
  stepIdx,
  onStepChange,
  onClose,
  onNavigate,
  activeBatchId,
  activeBatchCode,
}: JudgeDemoModeProps) {
  const [minimized, setMinimized] = useState(false);
  const [pacing, setPacing] = useState<"3min" | "7min">("3min");
  const [stats, setStats] = useState<ScopedStats>({
    batchCode: activeBatchCode,
    batchSeed: null,
    comparisonCount: 0,
    comparisonCode: null,
    trendCode: null,
    acceleratingTracks: null,
    changeEvents: null,
    modelCode: null,
    algorithmName: null,
    testRmse: null,
    workflowCode: null,
    agentCount: null,
  });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      fetchDatasets(),
      fetchComparisons(),
      fetchTrendRuns(),
      fetchModelVersions(),
      fetchAgentWorkflows(),
    ])
      .then(([ds, cmp, trd, mdl, wf]) => {
        if (cancelled) return;
        const targetId = activeBatchId ?? ds[0]?.id ?? null;
        const batch = ds.find((b) => b.id === targetId) ?? null;
        const bc = cmp.filter((c) => c.dataset_batch_id === targetId);
        const bt = trd.filter((t) => t.dataset_batch_id === targetId);
        const bm = mdl.filter((m) => m.training_batch_id === targetId);
        const bw = wf.filter((w) => w.dataset_batch_id === targetId);
        const bestMetric = bm[0]?.metrics_json.models.find(
          (x) => x.model_name === bm[0]?.metrics_json.best_model_name,
        );
        setStats({
          batchCode: batch?.batch_code ?? activeBatchCode,
          batchSeed: batch?.random_seed ?? null,
          comparisonCount: bc.length,
          comparisonCode: bc[0]?.comparison_code ?? null,
          trendCode: bt[0]?.analysis_code ?? null,
          acceleratingTracks: bt[0]
            ? Number(bt[0].summary_json.accelerating ?? bt[0].summary_json.accelerating_tracks ?? 0)
            : null,
          changeEvents: bt[0]
            ? Number(bt[0].summary_json.change_events ?? bt[0].summary_json.total_change_events ?? 0)
            : null,
          modelCode: bm[0]?.model_code ?? null,
          algorithmName: bm[0]?.algorithm_name ?? null,
          testRmse: bestMetric?.test_rmse ?? null,
          workflowCode: bw[0]?.workflow_code ?? null,
          agentCount: bw[0]?.steps.length ?? null,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, activeBatchId, activeBatchCode]);

  const slides = buildJudgeSlides(stats);
  const safeIdx = Math.max(0, Math.min(slides.length - 1, stepIdx));
  const s = slides[safeIdx]!;
  const pct = ((safeIdx + 1) / slides.length) * 100;

  useEffect(() => {
    if (!open) return;
    onNavigate(s.targetView);
    const el = document.querySelector(s.highlightSelector) as HTMLElement | null;
    if (el) {
      el.classList.add("ring-2", "ring-blue-500/70", "ring-offset-4", "rounded-3xl");
      return () => {
        el.classList.remove("ring-2", "ring-blue-500/70", "ring-offset-4", "rounded-3xl");
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, safeIdx, s.targetView, s.highlightSelector]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onStepChange(Math.min(slides.length - 1, safeIdx + 1));
      if (e.key === "ArrowLeft") onStepChange(Math.max(0, safeIdx - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, safeIdx, slides.length, onStepChange, onClose]);

  if (!open) return null;

  return (
    <aside
      role="region"
      aria-label="Interactive Judge Walkthrough"
      data-testid="judge-walkthrough-dock"
      className="rg-glass-strong fixed bottom-4 right-4 z-50 w-[min(480px,calc(100vw-2rem))] rounded-3xl border border-rg-primary/50 p-4 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="blue" className="!px-2 !py-0.5 !text-[10px]">
            JUDGE DEMO
          </StatusBadge>
          <StatusBadge tone="lavender" className="!px-2 !py-0.5 !text-[10px]">
            {s.tag}
          </StatusBadge>
          <span className="text-[11px] font-bold text-rg-muted" data-testid="judge-step-indicator">
            {s.step} / {slides.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPacing((p) => (p === "3min" ? "7min" : "3min"))}
            className="rounded-lg border border-rg-lavender bg-rg-lavender-soft/70 px-2 py-0.5 text-[10px] font-bold text-rg-lavender-accent"
          >
            {pacing === "3min" ? "3-Min" : "7-Min"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                void document.documentElement.requestFullscreen?.().catch(() => null);
              } else {
                void document.exitFullscreen?.().catch(() => null);
              }
            }}
            className="rounded-lg border border-slate-200 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-rg-muted hover:text-rg-ink"
          >
            Fullscreen
          </button>
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            className="rounded-lg border border-slate-200 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-rg-muted hover:text-rg-ink"
          >
            {minimized ? "Expand" : "Hide"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-rg-muted hover:text-rose-700"
          >
            Exit
          </button>
        </div>
      </div>

      <div className="mt-2 flex gap-1" role="tablist" aria-label="Walkthrough steps">
        {slides.map((sl, i) => (
          <button
            key={sl.step}
            type="button"
            aria-label={`Jump to step ${sl.step}: ${sl.title}`}
            onClick={() => onStepChange(i)}
            className={`h-1.5 flex-1 rounded-full transition ${
              i <= safeIdx ? "bg-rg-primary" : "bg-rg-blue-soft hover:bg-rg-blue"
            }`}
          />
        ))}
      </div>

      {!minimized && (
        <>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-rg-primary">
                {s.title}
              </p>
              {(stats.batchCode || activeBatchId) && (
                <span
                  data-testid="judge-batch-badge"
                  className="font-mono text-[10px] font-semibold text-rg-muted"
                >
                  {stats.batchCode ?? `Batch ${activeBatchId?.slice(0, 8)}…`}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-sm font-extrabold text-rg-ink">{s.headline}</h2>
            <p className="mt-1 text-xs leading-snug text-rg-muted">
              {pacing === "3min" ? s.quickCue : s.detailCue}
            </p>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={() => onStepChange(Math.max(0, safeIdx - 1))}
                className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={() => onStepChange(0)}
                className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
              >
                Restart
              </button>
            </div>
            <span className="text-[10px] font-semibold text-rg-muted">{Math.round(pct)}%</span>
            {safeIdx < slides.length - 1 ? (
              <button
                type="button"
                onClick={() => onStepChange(safeIdx + 1)}
                className="rg-btn-primary !px-3 !py-1 !text-[11px]"
              >
                Next →
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="rg-btn-primary !px-3 !py-1 !text-[11px]"
              >
                Finish ✓
              </button>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
