import { useState } from "react";

import { ApiError, generateSyntheticDataset } from "../api";
import type { AppView, UserProfile } from "../types";
import { AlertBanner, GlassCard, StatusBadge } from "./ui";

interface HelpDemoViewProps {
  user: UserProfile;
  onNavigate: (view: AppView) => void;
}

interface DemoStep {
  num: number;
  title: string;
  desc: string;
  view: AppView;
  permission?: string;
}

const DEMO_STEPS: DemoStep[] = [
  {
    num: 1,
    title: "Load Labelled Synthetic Dataset",
    desc: "Seed 10 virtual rail/weld specimens × 5 successive USFD cycles with controlled QA anomalies.",
    view: "datasets",
    permission: "analysis:read",
  },
  {
    num: 2,
    title: "Inspect Track Hierarchy & Assets",
    desc: "Browse virtual Zone → Division → Section → Block nodes and rail/weld asset profiles.",
    view: "assets",
    permission: "assets:read",
  },
  {
    num: 3,
    title: "Review Historical USFD Inspections",
    desc: "Explore run-by-run dimensionless observations, missing-data flags, and maintenance notes.",
    view: "history",
    permission: "analysis:read",
  },
  {
    num: 4,
    title: "Compare Successive Runs & Match Observations",
    desc: "Run Exact, Greedy, and Optimal Hungarian linkage; route ambiguous pairs to human review.",
    view: "comparisons",
    permission: "analysis:read",
  },
  {
    num: 5,
    title: "Analyze Synthetic Growth Trends & Change Points",
    desc: "Evaluate Theil-Sen slopes, Mann-Kendall significance, CUSUM jumps, and transition matrix.",
    view: "trends",
    permission: "analysis:read",
  },
  {
    num: 6,
    title: "Run Reproducible ML Forecasting & Uncertainty",
    desc: "Compare Naive, Linear Regression, Random Forest & Gradient Boosting with 90% intervals.",
    view: "predictions",
    permission: "analysis:read",
  },
  {
    num: 7,
    title: "Explore Interactive 3D Digital Twin",
    desc: "Rotate/zoom translucent rail & weld specimen, scrub timeline, toggle 2D SVG fallback.",
    view: "digital_twin",
    permission: "analysis:read",
  },
  {
    num: 8,
    title: "Review 7 Bounded Advisory AI Agents",
    desc: "Run deterministic read-only agents and enforce the mandatory human approval gate.",
    view: "agents",
    permission: "analysis:read",
  },
  {
    num: 9,
    title: "Generate Watermarked PDF / CSV / JSON Report",
    desc: "Export provenance-tagged research reports and process the human review queue.",
    view: "reports",
    permission: "analysis:read",
  },
  {
    num: 10,
    title: "Verify Security & SHA-256 Audit Chain",
    desc: "Inspect append-only audit logs and verify cryptographic tamper-evidence.",
    view: "admin_audit",
    permission: "admin:audit:read",
  },
];

export function HelpDemoView({ user, onNavigate }: HelpDemoViewProps) {
  const canGenerate = user.permissions.includes("datasets:generate");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSeedDemo() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const targetDivs =
        user.division_scopes.includes("*") || user.division_scopes.length === 0
          ? ["NR", "CR"]
          : user.division_scopes.slice(0, 2);
      const batch = await generateSyntheticDataset({
        name: "Guided Evaluator Demo Pack",
        random_seed: 202607,
        division_scopes: targetDivs,
        specimen_count: 10,
        run_count: 5,
        missing_value_count: 2,
        duplicate_record_count: 2,
      });
      setNotice(
        `Loaded synthetic demo batch ${batch.batch_code} (${batch.record_count} observations across ${targetDivs.join(", ")}). Follow Steps 2–10 below.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not seed demo pack.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="lavender">GUIDED EVALUATOR WALKTHROUGH · SYNTHETIC ONLY</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Help, Documentation &amp; End-to-End Demo Workflow
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-rg-muted">
              Seed one reproducible synthetic USFD fixture below, then step through every linked
              module — from ingestion and Hungarian matching through statistical trends, ML
              uncertainty, 3D Digital Twin, 7 bounded agents, and watermarked PDF reporting.
            </p>
          </div>
          {canGenerate && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedDemo()}
              className="rg-btn-primary"
            >
              {busy ? "Loading Demo Pack…" : "Load Synthetic Demo Pack"}
            </button>
          )}
        </div>
        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success" className="mt-3">{notice}</AlertBanner>}
      </GlassCard>

      <div className="grid gap-3.5 sm:grid-cols-2">
        {DEMO_STEPS.map((step) => {
          const allowed = !step.permission || user.permissions.includes(step.permission);
          return (
            <div key={step.num} className="rg-glass rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rg-blue text-xs font-bold text-rg-primary">
                    {step.num}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-rg-ink">{step.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-rg-muted">{step.desc}</p>
                  </div>
                </div>
                {allowed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(step.view)}
                    className="shrink-0 rounded-lg border border-rg-blue bg-rg-blue/60 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-rg-blue"
                  >
                    Open →
                  </button>
                ) : (
                  <StatusBadge tone="slate">Restricted</StatusBadge>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <GlassCard variant="mint">
          <h3 className="text-sm font-bold text-rg-mint-accent">Advisory Safety Guardrails</h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-rg-ink">
            <li>Zero autonomous railway control, signalling, or maintenance scheduling.</li>
            <li>Synthetic dimensionless demo bins (`OBS_DEMO`, `REM_DEMO`, `IMR_DEMO`) only.</li>
            <li>Database CHECK constraint blocks synthetic models from claiming field validation.</li>
            <li>Ambiguous defect matches and agent dossiers require human review.</li>
          </ul>
        </GlassCard>

        <GlassCard variant="blue">
          <h3 className="text-sm font-bold text-blue-900">Research Scope &amp; Limitations</h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-rg-ink">
            <li>No Indian Railways / RDSO approval or real USFD dataset calibration yet.</li>
            <li>Virtual 3D Digital Twin is conceptual geometry — not ultrasonic physics simulation.</li>
            <li>`GradientBoostingRegressor` replaces `XGBoost` for 512 MB free-tier stability (ADR-0002).</li>
            <li>All 7 advisory agents run in `deterministic_local` mode (zero external LLM calls).</li>
          </ul>
        </GlassCard>
      </div>
    </div>
  );
}
export default HelpDemoView;
