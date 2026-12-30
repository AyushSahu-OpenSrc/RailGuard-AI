import { lazy, Suspense, type FormEvent, useCallback, useEffect, useState } from "react";

import { ApiError, checkAbacScope, fetchDashboardSummary, fetchDivisions } from "../api";
import { GUIDED_WORKFLOW_STEPS } from "../guidedDemo";
import type { AppView, DashboardSummary, ScopeCheckResponse, UserProfile } from "../types";
import { SyntheticNetworkMap } from "./SyntheticNetworkMap";
import { JudgeDemoMode } from "./JudgeDemoMode";
import { AlertBanner, GlassCard, KpiTile, StatusBadge } from "./ui";

const CommandCenterCharts = lazy(() =>
  import("./CommandCenterCharts").then((m) => ({ default: m.CommandCenterCharts })),
);

interface SecurityOverviewProps {
  user: UserProfile;
  onNavigate?: (view: AppView) => void;
  onSelectSpecimenForTwin?: (specimenId: string, batchId: string, specimenCode?: string) => void;
  onSyncSpecimen?: (specimenId: string, batchId: string, specimenCode: string) => void;
  onStartGuidedDemo?: () => Promise<void> | void;
  demoBusy?: boolean;
  demoProgress?: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  viewer: "Viewer (Least Privilege)",
  analyst: "USFD Analyst",
  engineer_reviewer: "Engineer Reviewer",
  security_admin: "Security Administrator",
};

const PERMISSION_OPTIONS = [
  "scope:check",
  "analysis:read",
  "review:write",
  "admin:users:read",
  "admin:audit:verify",
];

export function SecurityOverview({
  user,
  onNavigate,
  onSelectSpecimenForTwin,
  onSyncSpecimen,
  onStartGuidedDemo,
  demoBusy = false,
  demoProgress = null,
}: SecurityOverviewProps) {
  const canAnalyze = user.permissions.includes("analysis:read");
  const [divisions, setDivisions] = useState<string[]>(["NR", "CR", "WR", "ER", "SR"]);
  const [targetDivision, setTargetDivision] = useState("NR");
  const [requiredPermission, setRequiredPermission] = useState("analysis:read");
  const [requiredClearance, setRequiredClearance] = useState(1);
  const [result, setResult] = useState<ScopeCheckResponse | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [securityOpen, setSecurityOpen] = useState(!canAnalyze);
  const [judgeOpen, setJudgeOpen] = useState(false);

  const loadSummary = useCallback(() => {
    fetchDashboardSummary()
      .then(setSummary)
      .catch(() => {
        // Graceful fallback if summary unavailable
      });
  }, []);

  useEffect(() => {
    fetchDivisions()
      .then((list) => {
        if (list.length > 0) {
          setDivisions(list);
          setTargetDivision((prev) => (list.includes(prev) ? prev : (list[0] ?? "NR")));
        }
      })
      .catch(() => {
        // Keep safe reference defaults if offline
      });
    loadSummary();
  }, [loadSummary]);

  async function handleCheck(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setChecking(true);
    try {
      const res = await checkAbacScope({
        target_division: targetDivision,
        required_permission: requiredPermission,
        required_clearance: requiredClearance,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Policy evaluation failed.");
    } finally {
      setChecking(false);
    }
  }

  const m = summary?.metrics;
  const readiness = summary?.workflow_readiness;
  const readyCount = readiness
    ? Object.values(readiness).filter(Boolean).length
    : 0;

  return (
    <div className="space-y-5">
      {/* RailGuard Command Center Hero */}
      <section className="rg-glass relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-rg-lavender/55 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-rg-mint/55 blur-3xl"
        />
        <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="blue">PS 07 · RESEARCH PROTOTYPE</StatusBadge>
              <StatusBadge tone="mint">ZERO TRUST ENABLED</StatusBadge>
              {canAnalyze && readiness && (
                <StatusBadge tone="lavender">
                  {readyCount}/{Object.keys(readiness).length} Pipeline Stages Ready
                </StatusBadge>
              )}
            </div>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-rg-ink sm:text-3xl">
              RailGuard Command Center
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-rg-muted">
              Run-on-run USFD defect growth analysis in rails and welds — from synthetic ingestion
              and spatial matching to statistical trends, ML uncertainty intervals, interactive 3D
              Digital Twin, bounded AI advisory review, and watermarked reporting.
            </p>
            {demoProgress && (
              <p className="mt-2.5 inline-flex items-center gap-2 rounded-xl border border-rg-blue bg-white/90 px-3 py-1.5 text-xs font-semibold text-rg-primary">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rg-primary" />
                {demoProgress}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:min-w-[256px] lg:flex-col lg:items-stretch">
            {canAnalyze && onStartGuidedDemo && (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void onStartGuidedDemo()}
                className="rg-btn-primary whitespace-nowrap !px-5 !py-3 !text-sm shadow-md"
              >
                {demoBusy ? "Preparing Demo…" : "Start Guided Demo"}
              </button>
            )}
            <div className="flex flex-wrap gap-2">
              {canAnalyze && onNavigate && (
                <>
                  <button
                    type="button"
                    onClick={() => setJudgeOpen(true)}
                    className="rg-btn-secondary flex-1 whitespace-nowrap !border-rg-lavender !bg-rg-lavender-soft/80 !px-3.5 !py-2 !text-xs !text-rg-lavender-accent hover:!bg-rg-lavender"
                  >
                    Judge Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("digital_twin")}
                    className="rg-btn-secondary flex-1 whitespace-nowrap !px-3.5 !py-2 !text-xs"
                  >
                    3D Twin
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
                    className="rg-btn-secondary whitespace-nowrap !px-3 !py-2 !text-xs"
                  >
                    Present
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Live Backend Research Metrics */}
      {m && canAnalyze && (
        <section>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-rg-ink">Live Workspace Summary</h2>
            <span className="text-xs text-rg-muted">
              Real persisted records · Synthetic dimensionless fixtures only
            </span>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile
              label="Synthetic Datasets"
              value={m.dataset_batches}
              tone="blue"
              caption={`${m.virtual_specimens} specimens · ${m.inspection_runs} runs`}
            />
            <KpiTile
              label="Observation QA"
              value={`${summary?.completeness_pct ?? 0}%`}
              tone="mint"
              caption={`${m.observations} obs · ${m.missing_observations} miss · ${m.duplicate_observations} dup`}
            />
            <KpiTile
              label="Comparisons & Trends"
              value={`${m.comparisons} / ${m.trend_runs}`}
              tone="lavender"
              caption={
                summary?.latest_trend
                  ? `${summary.latest_trend.accelerating_tracks} accel. · ${summary.latest_trend.total_change_events} change pts`
                  : "Run comparison & trend analysis"
              }
            />
            <KpiTile
              label="ML Models & Reviews"
              value={m.model_versions}
              caption={
                summary?.latest_model?.test_rmse !== null &&
                summary?.latest_model?.test_rmse !== undefined
                  ? `Best RMSE ${summary.latest_model.test_rmse.toFixed(2)} · ${m.pending_reviews} pending reviews`
                  : `${m.pending_reviews} pending human reviews`
              }
            />
          </div>
        </section>
      )}

      {/* Interactive Synthetic Network Diagram */}
      {canAnalyze && onNavigate && (summary?.network_specimens?.length ?? 0) > 0 && (
        <SyntheticNetworkMap
          specimens={summary?.network_specimens ?? []}
          onNavigate={onNavigate}
          onSelectSpecimenForTwin={onSelectSpecimenForTwin}
          onSyncSpecimen={onSyncSpecimen}
        />
      )}

      {/* 10-Step Interactive Evaluator Workflow Pipeline */}
      {canAnalyze && onNavigate && (
        <section>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-rg-ink">10-Step Research Workflow</h2>
            <button
              type="button"
              onClick={() => onNavigate("help_demo")}
              className="text-xs font-semibold text-rg-primary hover:underline"
            >
              Open Full Demo Guide →
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {GUIDED_WORKFLOW_STEPS.map((step) => {
              const ready = readiness?.[step.key] ?? false;
              return (
                <button
                  key={step.num}
                  type="button"
                  onClick={() => onNavigate(step.view)}
                  className="rg-glass rg-glass-interactive group flex flex-col justify-between rounded-2xl p-3.5 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rg-blue/80 text-[11px] font-bold text-blue-900">
                      {step.num}
                    </span>
                    <StatusBadge tone={ready ? "mint" : "slate"} className="!px-2 !py-0 !text-[10px]">
                      {ready ? "Ready" : "Pending"}
                    </StatusBadge>
                  </div>
                  <p className="mt-2.5 text-[13px] font-bold text-rg-ink transition group-hover:text-rg-primary">
                    {step.shortTitle}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-rg-muted">
                    {step.cue}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Recharts Visualizations (Lazy-loaded to keep initial bundle lean) */}
      {canAnalyze && summary && onNavigate && (
        <Suspense
          fallback={
            <div className="rg-glass rounded-2xl p-6 text-center text-xs text-rg-muted">
              Loading live research charts…
            </div>
          }
        >
          <CommandCenterCharts summary={summary} onNavigate={onNavigate} />
        </Suspense>
      )}

      {/* Recent Activity & Research Guardrails */}
      {summary &&
        ((summary.recent_activity?.length ?? 0) > 0 || (summary.limitations?.length ?? 0) > 0) && (
          <div className="grid gap-5 lg:grid-cols-12">
            {(summary.recent_activity?.length ?? 0) > 0 && (
              <GlassCard className="lg:col-span-7">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-rg-ink">
                    Recent Security &amp; Research Activity
                  </h2>
                  {onNavigate && user.permissions.includes("admin:audit:read") && (
                    <button
                      type="button"
                      onClick={() => onNavigate("admin_audit")}
                      className="text-xs font-semibold text-rg-primary hover:underline"
                    >
                      Verify Hash Chain →
                    </button>
                  )}
                </div>
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {(summary.recent_activity ?? []).map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          tone={
                            ev.decision === "ALLOW"
                              ? "mint"
                              : ev.decision === "DENY"
                                ? "rose"
                                : "blue"
                          }
                        >
                          {ev.decision}
                        </StatusBadge>
                        <span className="font-mono font-medium text-rg-ink">{ev.action}</span>
                      </div>
                      <span className="text-[11px] text-rg-muted">
                        {new Date(ev.created_at).toISOString().slice(11, 19)}Z
                      </span>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            )}
            <GlassCard
              variant="lavender"
              className={
                (summary.recent_activity?.length ?? 0) > 0 ? "lg:col-span-5" : "lg:col-span-12"
              }
            >
              <h2 className="text-sm font-bold text-rg-lavender-accent">
                Advisory Guardrails &amp; Limitations
              </h2>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-rg-ink">
                {(summary.limitations ?? []).map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </GlassCard>
          </div>
        )}

      {/* Zero Trust Account Strip & Collapsible Live Policy Tester */}
      <GlassCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-rg-ink">Zero Trust Session &amp; Access Control</h2>
            <StatusBadge tone="blue">{ROLE_LABELS[user.role] ?? user.role}</StatusBadge>
            <StatusBadge tone="lavender">
              Scope:{" "}
              {user.division_scopes.length === 0
                ? "None"
                : user.division_scopes.includes("*")
                  ? "ALL (*)"
                  : user.division_scopes.join(", ")}
            </StatusBadge>
            <StatusBadge tone={user.mfa_enabled ? "mint" : "amber"}>
              {user.mfa_enabled ? "MFA Protected" : "MFA Optional"}
            </StatusBadge>
            <StatusBadge tone="slate">L{user.clearance_level}/3</StatusBadge>
          </div>
          {canAnalyze && (
            <button
              type="button"
              onClick={() => setSecurityOpen((o) => !o)}
              className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
            >
              {securityOpen ? "Hide Policy Tester" : "Test ABAC Policy"}
            </button>
          )}
        </div>

        {securityOpen && (
          <div className="mt-5 grid gap-5 border-t border-slate-100 pt-5 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h3 className="text-sm font-bold text-rg-ink">Least-Privilege Permissions</h3>
              <p className="mt-1 text-xs text-rg-muted">
                Immutable permissions derived from your assigned role. All other actions are denied
                by default.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {user.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="rounded-lg border border-rg-blue/80 bg-rg-blue-soft/85 px-2.5 py-1 font-mono text-[11px] font-medium text-blue-900"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <h3 className="text-sm font-bold text-rg-ink">Live ABAC Policy Evaluation</h3>
              <p className="mt-1 text-xs text-rg-muted">
                Test how the backend evaluates your role, division scope, and clearance. Every
                evaluation is logged in the hash-chained audit trail.
              </p>

              <form onSubmit={handleCheck} className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="abac-div" className="mb-1 block text-xs font-semibold text-rg-ink">
                    Target Division
                  </label>
                  <select
                    id="abac-div"
                    value={targetDivision}
                    onChange={(e) => setTargetDivision(e.target.value)}
                    className="rg-input"
                  >
                    {divisions.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="abac-perm" className="mb-1 block text-xs font-semibold text-rg-ink">
                    Permission
                  </label>
                  <select
                    id="abac-perm"
                    value={requiredPermission}
                    onChange={(e) => setRequiredPermission(e.target.value)}
                    className="rg-input"
                  >
                    {PERMISSION_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="abac-clr" className="mb-1 block text-xs font-semibold text-rg-ink">
                    Required Clearance
                  </label>
                  <select
                    id="abac-clr"
                    value={requiredClearance}
                    onChange={(e) => setRequiredClearance(Number(e.target.value))}
                    className="rg-input"
                  >
                    <option value={1}>Level 1</option>
                    <option value={2}>Level 2</option>
                    <option value={3}>Level 3</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <button type="submit" disabled={checking} className="rg-btn-primary">
                    {checking ? "Evaluating…" : "Evaluate Access Policy"}
                  </button>
                </div>
              </form>

              {error && (
                <AlertBanner tone="error" className="mt-4">
                  {error}
                </AlertBanner>
              )}

              {result && (
                <div
                  role="status"
                  className={`mt-4 rounded-2xl border p-4 text-sm ${
                    result.allowed
                      ? "border-teal-200 bg-rg-mint-soft/90 text-teal-950"
                      : "border-rose-200 bg-rose-50/90 text-rose-950"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={result.allowed ? "mint" : "rose"}>
                      {result.allowed ? "ALLOW" : "DENY"}
                    </StatusBadge>
                    <span className="font-semibold">
                      {result.evaluated_division} · {result.required_permission} · Level{" "}
                      {result.required_clearance}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs">{result.reason}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </GlassCard>

      {onNavigate && (
        <JudgeDemoMode
          open={judgeOpen}
          onClose={() => setJudgeOpen(false)}
          onNavigate={onNavigate}
          summary={summary}
        />
      )}
    </div>
  );
}
