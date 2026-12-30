import { useEffect, useState } from "react";

import type { AppView, DashboardSummary } from "../types";
import { StatusBadge } from "./ui";

interface JudgeDemoModeProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
  summary: DashboardSummary | null;
}

interface Slide {
  step: number;
  title: string;
  tag: string;
  headline: string;
  points: string[];
  targetView: AppView;
  actionLabel: string;
}

export function JudgeDemoMode({
  open,
  onClose,
  onNavigate,
  summary,
}: JudgeDemoModeProps) {
  const [idx, setIdx] = useState(0);

  const m = summary?.metrics;
  const lm = summary?.latest_model;
  const lt = summary?.latest_trend;

  const slides: Slide[] = [
    {
      step: 1,
      title: "Problem Introduction",
      tag: "PS 07",
      headline: "Why Run-on-Run USFD Defect Growth Analysis Matters",
      points: [
        "Ultrasonic Flaw Detection (USFD) generates repeated inspection logs across rails and welds.",
        "Comparing successive runs manually makes it hard to track subtle crack growth, ambiguous locations, and accelerating trends.",
        "RailGuard AI provides a human-reviewed research platform to unify comparison, trend detection, forecasting, and reporting.",
      ],
      targetView: "overview",
      actionLabel: "View Command Center",
    },
    {
      step: 2,
      title: "Existing System Limitations",
      tag: "Gap Analysis",
      headline: "Fragmented Logs, No Leakage-Free Forecasting & Missing Auditability",
      points: [
        "Spreadsheet workflows risk silent imputation of missing values and duplicate observations.",
        "Single-split or ungrouped ML evaluations leak asset identity between training and testing.",
        "Black-box outputs without provenance, uncertainty intervals, or human review gates cannot support engineering decisions.",
      ],
      targetView: "datasets",
      actionLabel: "Inspect Data Provenance",
    },
    {
      step: 3,
      title: "Synthetic Dataset Demonstration",
      tag: "Live DB",
      headline: m
        ? `${m.dataset_batches} Synthetic Batches · ${m.virtual_specimens} Virtual Specimens · ${m.observations} Observations`
        : "Reproducible Small / Medium / Large Synthetic Experiments",
      points: [
        "Generates 5 fictional observation patterns (Linear, Accelerating Quadratic, Step Jump, Plateau, Noisy Volatile).",
        `Current completeness: ${summary?.completeness_pct ?? 0}% (${m?.missing_observations ?? 0} missing, ${m?.duplicate_observations ?? 0} duplicate candidates preserved as flagged).`,
        "Every record carries a SHA-256 hash and explicit dimensionless synthetic provenance.",
      ],
      targetView: "datasets",
      actionLabel: "Open Datasets & Presets",
    },
    {
      step: 4,
      title: "Historical Inspection Comparison",
      tag: "Matching",
      headline: "Exact, Greedy Proximity & Optimal Hungarian Spatial Linkage",
      points: [
        `${m?.comparisons ?? 0} persisted comparison run(s) link baseline and target inspection cycles.`,
        "Competing candidates within chainage tolerance are flagged as AMBIGUOUS and routed to human review.",
        "Evaluates synthetic precision, recall, F1-score, and unmatched record rate transparently.",
      ],
      targetView: "comparisons",
      actionLabel: "Open Run Comparison",
    },
    {
      step: 5,
      title: "Growth Analytics & Change Detection",
      tag: "Statistics",
      headline: lt
        ? `${lt.total_tracks} Tracks · ${lt.accelerating_tracks} Accelerating · ${lt.total_change_events} Change Events`
        : "Theil-Sen Slope, Mann-Kendall & Two-Sided CUSUM",
      points: [
        "Non-parametric Theil-Sen slope resists outlier noise across short USFD sequences.",
        "Mann-Kendall significance testing separates monotonic growth from random oscillation.",
        "Unified Defect Growth Analytics switcher links Comparison, Trends, and ML Forecasts seamlessly.",
      ],
      targetView: "trends",
      actionLabel: "Open Growth Trends",
    },
    {
      step: 6,
      title: "Reproducible ML Research Forecasting",
      tag: "ML Engine",
      headline: lm
        ? `${lm.model_code}: ${lm.algorithm_name} (Test RMSE ${lm.test_rmse?.toFixed(2) ?? "—"})`
        : "5× Repeated Asset-Grouped Evaluation with Conformal Intervals",
      points: [
        "Benchmarks Naive Persistence, Linear Regression, Random Forest, and Gradient Boosting.",
        "Strict validation-only model selection prevents test-set peeking; 90% residual-quantile intervals quantify uncertainty.",
        "Outputs are illustrative research projections — NOT certified remaining service life (RSL).",
      ],
      targetView: "predictions",
      actionLabel: "Open ML Forecasts & Model Card",
    },
    {
      step: 7,
      title: "Interactive 3D Digital Twin",
      tag: "Visualization",
      headline: "Illustrative Steel Rail & Weld Specimen Laboratory",
      points: [
        "Three.js metallic Vignoles rail + translucent weld collar with X-Ray/Solid toggle, Cross-Section camera, Fullscreen, and Play/Pause playback.",
        "Side-by-side Baseline vs Current cycle readout + Progression Sparkline with 90% forecast interval.",
        "Includes automatic 2D SVG schematic fallback for unsupported devices.",
      ],
      targetView: "digital_twin",
      actionLabel: "Launch 3D Digital Twin",
    },
    {
      step: 8,
      title: "Seven-Agent Evidence Review",
      tag: "Governance",
      headline: "Radial Hub-and-Spoke Deterministic Orchestration (NO LLM / 0 Paid APIs)",
      points: [
        "Central AI Research Coordinator orchestrates 7 bounded, read-only research-support agents.",
        "Reconciles cross-module conflicts (QA exclusions, val/test divergence, ambiguous matches) with exact DB evidence refs.",
        "Mandatory human approval gate blocks autonomous actions.",
      ],
      targetView: "agents",
      actionLabel: "Open AI Agents Studio",
    },
    {
      step: 9,
      title: "Publication-Grade Research Reports",
      tag: "Exports",
      headline: "Unicode Branded PDF Reports with Vector Charts & Tables",
      points: [
        "Includes Executive Summary, KPI strip, Model Comparison bar chart (±std bars), Historical Growth line chart, Agent Findings, and Page X of Y footer.",
        "Zero raw JSON dumps; explicit batch_id filtering guarantees report consistency.",
        "Supports PDF, formula-safe CSV, and structured JSON exports.",
      ],
      targetView: "reports",
      actionLabel: "Open Reports Console",
    },
    {
      step: 10,
      title: "Innovation, Limitations & Future Scope",
      tag: "Roadmap",
      headline: "Ready for Authorized Railway Data & Independent Validation",
      points: [
        "Key Innovation: Unified Zero Trust full-stack research pipeline combining spatial matching, conformal ML, 3D Digital Twin, and deterministic multi-agent reconciliation.",
        "Honest Limitations: Synthetic dimensionless fixtures only; no RDSO certification or external LLM integration.",
        "Next Step: Authorized Indian Railways GMT + USFD dataset integration, physics-informed degradation models, and independent metallurgical review.",
      ],
      targetView: "overview",
      actionLabel: "Return to Command Center",
    },
  ];

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setIdx((p) => Math.min(slides.length - 1, p + 1));
      if (e.key === "ArrowLeft") setIdx((p) => Math.max(0, p - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, slides.length]);

  if (!open) return null;
  const s = slides[idx]!;
  const pct = ((idx + 1) / slides.length) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Judge presentation mode"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-md"
    >
      <div className="rg-glass-strong flex w-full max-w-3xl flex-col rounded-3xl border border-rg-blue p-6 shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusBadge tone="blue">JUDGE PRESENTATION MODE</StatusBadge>
            <StatusBadge tone="lavender">{s.tag}</StatusBadge>
            <span className="text-xs font-bold text-rg-muted">
              {s.step} / {slides.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white/90 px-3 py-1 text-xs font-semibold text-rg-muted hover:text-rg-ink"
          >
            Exit (Esc)
          </button>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-rg-blue-soft">
          <div
            className="h-full rounded-full bg-rg-primary transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="mt-6">
          <p className="text-xs font-bold uppercase tracking-wider text-rg-primary">{s.title}</p>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-rg-ink sm:text-2xl">
            {s.headline}
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-rg-ink">
            {s.points.map((pt, i) => (
              <li
                key={i}
                className="flex items-start gap-2.5 rounded-xl border border-rg-blue/50 bg-white/80 px-3.5 py-2.5 text-[13px]"
              >
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rg-primary" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => setIdx((p) => Math.max(0, p - 1))}
              className="rg-btn-secondary !px-3.5 !py-2 !text-xs"
            >
              ← Previous
            </button>
            <button
              type="button"
              onClick={() => setIdx(0)}
              className="rg-btn-secondary !px-3 !py-2 !text-xs"
            >
              Restart
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onNavigate(s.targetView);
              onClose();
            }}
            className="rounded-xl border border-rg-lavender bg-rg-lavender-soft px-3.5 py-2 text-xs font-bold text-rg-lavender-accent hover:bg-rg-lavender"
          >
            {s.actionLabel} →
          </button>

          {idx < slides.length - 1 ? (
            <button
              type="button"
              onClick={() => setIdx((p) => Math.min(slides.length - 1, p + 1))}
              className="rg-btn-primary !px-5 !py-2 !text-xs"
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rg-btn-primary !px-5 !py-2 !text-xs"
            >
              Finish Presentation
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
export default JudgeDemoMode;
