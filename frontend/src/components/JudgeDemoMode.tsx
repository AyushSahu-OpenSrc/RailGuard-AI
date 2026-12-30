import { useEffect, useState } from "react";

import type { AppView, DashboardSummary } from "../types";
import { StatusBadge } from "./ui";

interface JudgeDemoModeProps {
  open: boolean;
  stepIdx: number;
  onStepChange: (idx: number) => void;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
  summary: DashboardSummary | null;
  activeBatchId: string | null;
  activeBatchCode: string | null;
}

interface JudgeSlide {
  step: number;
  title: string;
  tag: string;
  headline: string;
  cue: string;
  targetView: AppView;
  highlightSelector: string;
}

function buildJudgeSlides(summary: DashboardSummary | null): JudgeSlide[] {
  const m = summary?.metrics;
  const lm = summary?.latest_model;
  const lt = summary?.latest_trend;
  return [
    {
      step: 1,
      title: "Problem Introduction",
      tag: "PS 07",
      headline: "Live Command Center & Synthetic Topology",
      cue: "Inspect live persisted KPIs and click any virtual rail circle or weld diamond on the network schematic.",
      targetView: "overview",
      highlightSelector: "main",
    },
    {
      step: 2,
      title: "Data & Provenance",
      tag: "Gap Fix",
      headline: m
        ? `${m.dataset_batches} Batches · ${m.virtual_specimens} Specimens · ${summary?.completeness_pct ?? 0}% Complete`
        : "Reproducible Synthetic Datasets & QA Flags",
      cue: "Missing values stay NULL and duplicate candidates are flagged — zero silent imputation.",
      targetView: "datasets",
      highlightSelector: "main",
    },
    {
      step: 3,
      title: "Inspection History",
      tag: "Live DB",
      headline: "Chronological Run-on-Run USFD Records",
      cue: "Every observation carries a SHA-256 hash and dimensionless synthetic provenance tag.",
      targetView: "history",
      highlightSelector: "main",
    },
    {
      step: 4,
      title: "Run Comparison",
      tag: "Matching",
      headline: "Exact, Greedy & Optimal Hungarian Linkage",
      cue: `${m?.comparisons ?? 0} comparison run(s) link successive cycles and route ambiguous pairs to human review.`,
      targetView: "comparisons",
      highlightSelector: "main",
    },
    {
      step: 5,
      title: "Growth Analytics",
      tag: "Statistics",
      headline: lt
        ? `${lt.total_tracks} Tracks · ${lt.accelerating_tracks} Accelerating · ${lt.total_change_events} Shifts`
        : "Theil-Sen Slope, Mann-Kendall & CUSUM",
      cue: "Non-parametric trend detection separates accelerating growth from random noise.",
      targetView: "trends",
      highlightSelector: "main",
    },
    {
      step: 6,
      title: "ML Forecasting",
      tag: "ML Engine",
      headline: lm
        ? `${lm.model_code}: ${lm.algorithm_name} (RMSE ${lm.test_rmse?.toFixed(2) ?? "—"})`
        : "5× Repeated Asset-Grouped Evaluation",
      cue: "Validation-only model selection prevents test leakage. Inspect the Model Card tab for limitations.",
      targetView: "predictions",
      highlightSelector: "main",
    },
    {
      step: 7,
      title: "3D Digital Twin",
      tag: "Dual 3D",
      headline: "Synchronized Baseline vs Selected Viewports",
      cue: "Drag either metallic 3D rail viewport to rotate both in sync. Try X-Ray, Cross-Section, Play, or Fullscreen.",
      targetView: "digital_twin",
      highlightSelector: '[data-judge-target="digital_twin"]',
    },
    {
      step: 8,
      title: "AI Research Agents",
      tag: "7 Agents",
      headline: "Radial Hub-and-Spoke Deterministic Review",
      cue: "All 7 read-only agents run deterministic_local synthesis (0 paid APIs) with conflict reconciliation.",
      targetView: "agents",
      highlightSelector: "main",
    },
    {
      step: 9,
      title: "Reports & PDF Export",
      tag: "Exports",
      headline: "Unicode Vector-Charted Research PDFs",
      cue: "Filtered strictly by batch_id to match the selected dataset, model, and completed agent workflow.",
      targetView: "reports",
      highlightSelector: "main",
    },
    {
      step: 10,
      title: "Summary & Future Scope",
      tag: "Roadmap",
      headline: "Ready for Authorized Data & Expert Review",
      cue: "Honest prototype: synthetic data only, no RDSO certification, Zero Trust RBAC/ABAC & hash-chained audit logs.",
      targetView: "help_demo",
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
  summary,
  activeBatchId,
  activeBatchCode,
}: JudgeDemoModeProps) {
  const [minimized, setMinimized] = useState(false);
  const slides = buildJudgeSlides(summary);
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
      className="rg-glass-strong fixed bottom-4 right-4 z-50 w-[min(460px,calc(100vw-2rem))] rounded-3xl border border-rg-primary/50 p-4 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="blue" className="!px-2 !py-0.5 !text-[10px]">
            LIVE JUDGE MODE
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
              {(activeBatchCode || activeBatchId) && (
                <span className="font-mono text-[10px] font-semibold text-rg-muted">
                  {activeBatchCode ?? `Batch ${activeBatchId?.slice(0, 8)}…`}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-sm font-extrabold text-rg-ink">{s.headline}</h2>
            <p className="mt-1 text-xs leading-snug text-rg-muted">{s.cue}</p>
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
