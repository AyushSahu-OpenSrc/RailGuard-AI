import { useCallback, useEffect, useState } from "react";

import { ApiError, adminFetchAuditEvents, adminVerifyAuditChain } from "../api";
import type { AuditEvent, AuditVerifyResponse } from "../types";

export function AdminAuditView() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [decisionFilter, setDecisionFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<AuditVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminFetchAuditEvents({
        decision: decisionFilter || undefined,
        action: actionFilter.trim() || undefined,
      });
      setEvents(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load audit log.");
    } finally {
      setLoading(false);
    }
  }, [decisionFilter, actionFilter]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  async function handleVerify() {
    setVerifying(true);
    setError(null);
    try {
      const res = await adminVerifyAuditChain();
      setVerification(res);
      await loadEvents();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Chain verification failed.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-rg-ink">
              Tamper-Evident Audit Log & Hash Chain
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Append-only SHA-256 hash-chained records with automatic redaction of sensitive keys.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={verifying}
            className="rg-btn-primary !text-xs"
          >
            {verifying ? "Verifying…" : "Verify Hash Chain"}
          </button>
        </div>

        {verification && (
          <div
            role="status"
            className={`mt-4 rounded-2xl border p-4 text-sm ${
              verification.valid
                ? "border-emerald-200 bg-emerald-50/85 text-emerald-950"
                : "border-rose-200 bg-rose-50/85 text-rose-950"
            }`}
          >
            <p className="font-bold">
              {verification.valid
                ? `Integrity Verified — ${verification.total_events} chained event(s)`
                : `Integrity Breach Detected at Event #${verification.broken_at_event_id}`}
            </p>
            <p className="mt-1 break-all font-mono text-[11px]">
              Head hash: {verification.head_hash}
            </p>
            {verification.reason && <p className="mt-1 text-xs">{verification.reason}</p>}
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <select
            aria-label="Filter audit events by decision"
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="rg-input"
          >
            <option value="">All Decisions</option>
            <option value="ALLOW">ALLOW</option>
            <option value="DENY">DENY</option>
            <option value="INFO">INFO</option>
          </select>
          <input
            type="text"
            aria-label="Filter audit events by action"
            placeholder="Filter action (e.g. auth.login)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rg-input"
          />
          <button type="button" onClick={() => void loadEvents()} className="rg-btn-secondary">
            Apply Filters
          </button>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-slate-500">Loading audit events…</p>
        ) : events.length === 0 ? (
          <p className="mt-5 text-sm text-slate-500">No audit events matched your filters.</p>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3.5 py-3">ID</th>
                  <th className="px-3.5 py-3">Decision</th>
                  <th className="px-3.5 py-3">Action</th>
                  <th className="px-3.5 py-3">Actor</th>
                  <th className="px-3.5 py-3">Hash</th>
                  <th className="px-3.5 py-3">Timestamp (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-blue-50/40">
                    <td className="px-3.5 py-2.5 font-mono text-slate-500">#{evt.id}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          evt.decision === "ALLOW"
                            ? "bg-emerald-100 text-emerald-800"
                            : evt.decision === "DENY"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {evt.decision}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-medium text-rg-ink">
                      {evt.action}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600">{evt.actor_email ?? "system"}</td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-500">
                      {evt.event_hash.slice(0, 12)}…
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-slate-500">
                      {new Date(evt.created_at).toISOString().replace("T", " ").slice(0, 19)}Z
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
