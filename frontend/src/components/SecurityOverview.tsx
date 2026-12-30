import { type FormEvent, useEffect, useState } from "react";

import { ApiError, checkAbacScope, fetchDivisions } from "../api";
import type { ScopeCheckResponse, UserProfile } from "../types";

interface SecurityOverviewProps {
  user: UserProfile;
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

export function SecurityOverview({ user }: SecurityOverviewProps) {
  const [divisions, setDivisions] = useState<string[]>(["NR", "CR", "WR", "ER", "SR"]);
  const [targetDivision, setTargetDivision] = useState("NR");
  const [requiredPermission, setRequiredPermission] = useState("analysis:read");
  const [requiredClearance, setRequiredClearance] = useState(1);
  const [result, setResult] = useState<ScopeCheckResponse | null>(null);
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

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Assigned Role
          </p>
          <p className="mt-2 text-lg font-bold text-rg-ink">
            {ROLE_LABELS[user.role] ?? user.role}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-rg-blue px-2.5 py-0.5 text-xs font-semibold text-rg-blue-accent">
            RBAC Active
          </span>
        </div>

        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Clearance Level
          </p>
          <p className="mt-2 text-lg font-bold tabular-nums text-rg-ink">
            Level {user.clearance_level} / 3
          </p>
          <p className="mt-2 text-xs text-slate-600">Enforced server-side on every check</p>
        </div>

        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Multi-Factor Auth
          </p>
          <p className="mt-2 text-lg font-bold text-rg-ink">
            {user.mfa_enabled ? "Protected" : "Not Enabled"}
          </p>
          <span
            className={`mt-2 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              user.mfa_enabled
                ? "bg-rg-mint text-rg-mint-accent"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {user.mfa_enabled
              ? `${user.recovery_codes_remaining} recovery codes left`
              : "Enroll in Account & MFA"}
          </span>
        </div>

        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Division Scopes
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {user.division_scopes.length > 0 ? (
              user.division_scopes.map((scope) => (
                <span
                  key={scope}
                  className="rounded-full bg-rg-lavender px-2.5 py-0.5 text-xs font-semibold text-rg-lavender-accent"
                >
                  {scope === "*" ? "ALL (*)" : scope}
                </span>
              ))
            ) : (
              <span className="text-sm text-slate-500">None assigned</span>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-600">ABAC scope boundary</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rg-glass rounded-2xl p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-rg-ink">Least-Privilege Permissions</h2>
          <p className="mt-1 text-xs text-slate-600">
            Immutable permissions derived from your assigned role. All other actions are denied by
            default.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {user.permissions.map((perm) => (
              <span
                key={perm}
                className="rounded-xl border border-blue-100 bg-blue-50/80 px-3 py-1.5 font-mono text-xs font-medium text-blue-800"
              >
                {perm}
              </span>
            ))}
          </div>
        </section>

        <section className="rg-glass rounded-2xl p-6 lg:col-span-7">
          <h2 className="text-base font-bold text-rg-ink">Live ABAC Policy Evaluation</h2>
          <p className="mt-1 text-xs text-slate-600">
            Test how the Zero Trust backend evaluates your role, division scope, and clearance.
            Every evaluation is recorded in the hash-chained audit log.
          </p>

          <form onSubmit={handleCheck} className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="abac-div" className="mb-1 block text-xs font-semibold text-slate-700">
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
              <label htmlFor="abac-perm" className="mb-1 block text-xs font-semibold text-slate-700">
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
              <label htmlFor="abac-clr" className="mb-1 block text-xs font-semibold text-slate-700">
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
            <div role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </div>
          )}

          {result && (
            <div
              role="status"
              className={`mt-4 rounded-2xl border p-4 text-sm ${
                result.allowed
                  ? "border-emerald-200 bg-emerald-50/85 text-emerald-950"
                  : "border-rose-200 bg-rose-50/85 text-rose-950"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    result.allowed
                      ? "bg-emerald-200/80 text-emerald-900"
                      : "bg-rose-200/80 text-rose-900"
                  }`}
                >
                  {result.allowed ? "ALLOW" : "DENY"}
                </span>
                <span className="font-semibold">
                  {result.evaluated_division} · {result.required_permission} · Level{" "}
                  {result.required_clearance}
                </span>
              </div>
              <p className="mt-1.5 text-xs">{result.reason}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
