import { type FormEvent, useEffect, useState } from "react";

import { ApiError, checkAbacScope, fetchDashboardSummary, fetchDivisions } from "../api";
import type { AppView, DashboardSummary, ScopeCheckResponse, UserProfile } from "../types";
import { AlertBanner, GlassCard, KpiTile, StatusBadge } from "./ui";

interface SecurityOverviewProps {
  user: UserProfile;
  onNavigate?: (view: AppView) => void;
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

interface ModuleCard {
  id: AppView;
  title: string;
  subtitle: string;
  tag: string;
  tone: "blue" | "lavender" | "mint";
  permission?: string;
}

const MODULE_LAUNCHPAD: ModuleCard[] = [
  {
    id: "hierarchy",
    title: "Track Hierarchy",
    subtitle: "Virtual zones, divisions, sections & block clearance",
    tag: "Phase 05",
    tone: "blue",
    permission: "assets:read",
  },
  {
    id: "assets",
    title: "Asset Registry",
    subtitle: "Rail & weld profiles, lifecycle & maintenance events",
    tag: "Phase 05",
    tone: "lavender",
    permission: "assets:read",
  },
  {
    id: "imports",
    title: "Import & Validation",
    subtitle: "Secure CSV/XLSX/JSON staging with rollback QA",
    tag: "Phase 06",
    tone: "mint",
    permission: "analysis:read",
  },
  {
    id: "comparisons",
    title: "Run Comparison",
    subtitle: "Hungarian, Greedy & Exact defect matching engine",
    tag: "Phase 07",
    tone: "blue",
    permission: "analysis:read",
  },
  {
    id: "trends",
    title: "Trend Analysis",
    subtitle: "Theil-Sen slope, Mann-Kendall & CUSUM change events",
    tag: "Phase 08",
    tone: "lavender",
    permission: "analysis:read",
  },
  {
    id: "predictions",
    title: "ML Predictions",
    subtitle: "Naive, Linear, Random Forest & Boosting benchmarks",
    tag: "Phase 10",
    tone: "blue",
    permission: "analysis:read",
  },
  {
    id: "digital_twin",
    title: "Digital Twin 3D",
    subtitle: "Virtual rail & weld simulation with 2D fallback",
    tag: "Phase 11",
    tone: "lavender",
    permission: "analysis:read",
  },
  {
    id: "agents",
    title: "AI Research Agents",
    subtitle: "7 bounded deterministic agents + approval gate",
    tag: "Phase 12",
    tone: "mint",
    permission: "analysis:read",
  },
  {
    id: "reports",
    title: "Reports & Reviews",
    subtitle: "Watermarked PDF/CSV/JSON exports & review queue",
    tag: "Phase 13",
    tone: "blue",
    permission: "analysis:read",
  },
  {
    id: "help_demo",
    title: "Help & Guided Demo",
    subtitle: "1-click synthetic pack & 10-step evaluator tour",
    tag: "Guide",
    tone: "mint",
  },
];

export function SecurityOverview({ user, onNavigate }: SecurityOverviewProps) {
  const [divisions, setDivisions] = useState<string[]>(["NR", "CR", "WR", "ER", "SR"]);
  const [targetDivision, setTargetDivision] = useState("NR");
  const [requiredPermission, setRequiredPermission] = useState("analysis:read");
  const [requiredClearance, setRequiredClearance] = useState(1);
  const [result, setResult] = useState<ScopeCheckResponse | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    fetchDashboardSummary()
      .then(setSummary)
      .catch(() => {
        // Graceful fallback if summary unavailable
      });
  }, []);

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

  const accessibleModules = MODULE_LAUNCHPAD.filter(
    (m) => !m.permission || user.permissions.includes(m.permission),
  );
  const m = summary?.metrics;

  return (
    <div className="space-y-5">
      {/* Live Backend Research Metrics */}
      {m && user.permissions.includes("analysis:read") && (
        <section>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-rg-ink">Live Workspace Summary</h2>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate("help_demo")}
                className="text-xs font-semibold text-rg-primary hover:underline"
              >
                Open Guided Evaluator Demo →
              </button>
            )}
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <KpiTile
              label="Synthetic Datasets"
              value={m.dataset_batches}
              tone="blue"
              caption={`${m.virtual_specimens} specimens · ${m.inspection_runs} runs`}
            />
            <KpiTile
              label="Observations & QA"
              value={m.observations}
              tone="mint"
              caption={`${summary?.completeness_pct ?? 0}% complete · ${m.missing_observations} miss · ${m.duplicate_observations} dup`}
            />
            <KpiTile
              label="Comparisons & Trends"
              value={`${m.comparisons} / ${m.trend_runs}`}
              tone="lavender"
              caption={
                summary?.latest_trend
                  ? `${summary.latest_trend.accelerating_tracks} accel. · ${summary.latest_trend.total_change_events} changes`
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

      {/* Account Security Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Assigned Role"
          value={ROLE_LABELS[user.role] ?? user.role}
          tone="blue"
          badge={<StatusBadge tone="blue">RBAC Active</StatusBadge>}
        />
        <KpiTile
          label="Clearance Level"
          value={`Level ${user.clearance_level} / 3`}
          caption="Enforced server-side on every request"
        />
        <KpiTile
          label="Multi-Factor Auth"
          value={user.mfa_enabled ? "Protected" : "Not Enabled"}
          tone={user.mfa_enabled ? "mint" : "amber"}
          badge={
            <StatusBadge tone={user.mfa_enabled ? "mint" : "amber"}>
              {user.mfa_enabled
                ? `${user.recovery_codes_remaining} recovery codes left`
                : "Enroll in Account & MFA"}
            </StatusBadge>
          }
        />
        <KpiTile
          label="Division Scopes"
          value={
            user.division_scopes.length === 0
              ? "None"
              : user.division_scopes.includes("*")
                ? "ALL (*)"
                : user.division_scopes.join(", ")
          }
          tone="lavender"
          caption="ABAC division boundary"
        />
      </div>

      {/* Research Module Launchpad */}
      {accessibleModules.length > 0 && onNavigate && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-rg-ink">Research Modules</h2>
            <span className="text-xs text-rg-muted">
              Synthetic research workspace · Human review required
            </span>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {accessibleModules.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className="rg-glass rg-glass-interactive group rounded-2xl p-4 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-rg-ink transition group-hover:text-rg-primary">
                    {mod.title}
                  </p>
                  <StatusBadge tone={mod.tone}>{mod.tag}</StatusBadge>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-rg-muted">{mod.subtitle}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recent Activity & Research Limitations */}
      {summary &&
        ((summary.recent_activity?.length ?? 0) > 0 || (summary.limitations?.length ?? 0) > 0) && (
          <div className="grid gap-5 lg:grid-cols-12">
            {(summary.recent_activity?.length ?? 0) > 0 && (
              <GlassCard className="lg:col-span-7">
                <h2 className="text-sm font-bold text-rg-ink">
                  Recent Security &amp; Research Activity
                </h2>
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
              className={(summary.recent_activity?.length ?? 0) > 0 ? "lg:col-span-5" : "lg:col-span-12"}
            >
              <h2 className="text-sm font-bold text-rg-lavender-accent">Research Limitations</h2>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-rg-ink">
                {(summary.limitations ?? []).map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </GlassCard>
          </div>
        )}

      {/* Permissions & Live ABAC Policy Evaluation */}
      <div className="grid gap-5 lg:grid-cols-12">
        <GlassCard className="lg:col-span-5">
          <h2 className="text-base font-bold text-rg-ink">Least-Privilege Permissions</h2>
          <p className="mt-1 text-xs text-rg-muted">
            Immutable permissions derived from your assigned role. All other actions are denied by
            default.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {user.permissions.map((perm) => (
              <span
                key={perm}
                className="rounded-xl border border-rg-blue/80 bg-rg-blue-soft/85 px-3 py-1.5 font-mono text-xs font-medium text-blue-900"
              >
                {perm}
              </span>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="lg:col-span-7">
          <h2 className="text-base font-bold text-rg-ink">Live ABAC Policy Evaluation</h2>
          <p className="mt-1 text-xs text-rg-muted">
            Test how the Zero Trust backend evaluates your role, division scope, and clearance.
            Every evaluation is recorded in the hash-chained audit log.
          </p>

          <form onSubmit={handleCheck} className="mt-4 grid gap-3 sm:grid-cols-3">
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
        </GlassCard>
      </div>
    </div>
  );
}
