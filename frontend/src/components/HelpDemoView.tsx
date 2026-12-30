import { useState } from "react";

import { ApiError, generateSyntheticDataset } from "../api";
import { GUIDED_WORKFLOW_STEPS } from "../guidedDemo";
import type { AppView, UserProfile } from "../types";
import { AlertBanner, GlassCard, StatusBadge } from "./ui";

interface HelpDemoViewProps {
  user: UserProfile;
  onNavigate: (view: AppView) => void;
  onStartGuidedDemo?: () => Promise<void> | void;
  demoBusy?: boolean;
  demoProgress?: string | null;
}

export function HelpDemoView({
  user,
  onNavigate,
  onStartGuidedDemo,
  demoBusy = false,
  demoProgress = null,
}: HelpDemoViewProps) {
  const canGenerate = user.permissions.includes("datasets:generate");
  const canAnalyze = user.permissions.includes("analysis:read");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSeedExtraBatch() {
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
        `Loaded synthetic demo batch ${batch.batch_code} (${batch.record_count} observations across ${targetDivs.join(", ")}).`,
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <StatusBadge tone="lavender">GUIDED EVALUATOR WALKTHROUGH · SYNTHETIC ONLY</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              8-Step Research Demonstration &amp; Documentation
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-rg-muted">
              Launch the interactive guided tour to automatically verify all synthetic fixtures and
              walk step by step from USFD ingestion and Hungarian defect matching to ML forecasting,
              3D Digital Twin, 7 bounded advisory agents, and watermarked PDF reporting.
            </p>
            {demoProgress && (
              <p className="mt-2 text-xs font-semibold text-rg-primary">{demoProgress}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {canAnalyze && onStartGuidedDemo && (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void onStartGuidedDemo()}
                className="rg-btn-primary"
              >
                {demoBusy ? "Preparing Demo…" : "Start Guided Demo"}
              </button>
            )}
            {canGenerate && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSeedExtraBatch()}
                className="rg-btn-secondary"
              >
                {busy ? "Loading Pack…" : "Load New Synthetic Batch"}
              </button>
            )}
          </div>
        </div>
        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success" className="mt-3">{notice}</AlertBanner>}
      </GlassCard>

      <div className="grid gap-3.5 sm:grid-cols-2">
        {GUIDED_WORKFLOW_STEPS.map((step) => {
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
                    <p className="mt-1 text-xs leading-relaxed text-rg-muted">{step.cue}</p>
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
