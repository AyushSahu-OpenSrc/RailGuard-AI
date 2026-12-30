import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  fetchBatchObservations,
  fetchBatchRuns,
  fetchDatasets,
  fetchSpecimenHistory,
} from "../api";
import type { DatasetBatch, DefectObservation, InspectionRun, SpecimenHistory } from "../types";

interface InspectionHistoryViewProps {
  initialBatchId: string | null;
  onBatchChange?: (batchId: string) => void;
}

export function InspectionHistoryView({
  initialBatchId,
  onBatchChange,
}: InspectionHistoryViewProps) {
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState<string>(initialBatchId ?? "");
  const [runs, setRuns] = useState<InspectionRun[]>([]);
  const [observations, setObservations] = useState<DefectObservation[]>([]);
  const [issueFilter, setIssueFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [specimenHistory, setSpecimenHistory] = useState<SpecimenHistory | null>(null);

  useEffect(() => {
    fetchDatasets()
      .then((list) => {
        setBatches(list);
        if (initialBatchId && list.some((b) => b.id === initialBatchId)) {
          setBatchId(initialBatchId);
        } else if (list[0]) {
          setBatchId((prev) => prev || list[0]!.id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load batches.");
        setLoading(false);
      });
  }, [initialBatchId]);

  const loadBatchDetails = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    setError(null);
    try {
      const [runList, obsList] = await Promise.all([
        fetchBatchRuns(batchId),
        fetchBatchObservations(batchId, {
          issue_filter: issueFilter,
          severity_label: severityFilter || undefined,
        }),
      ]);
      setRuns(runList);
      setObservations(obsList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load inspection history.");
    } finally {
      setLoading(false);
    }
  }, [batchId, issueFilter, severityFilter]);

  useEffect(() => {
    void loadBatchDetails();
  }, [loadBatchDetails]);

  async function handleInspectSpecimen(specimenId: string) {
    setError(null);
    try {
      const hist = await fetchSpecimenHistory(specimenId);
      setSpecimenHistory(hist);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load specimen history.");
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label htmlFor="hist-batch" className="mb-1 block text-xs font-semibold text-slate-700">
              Synthetic Dataset Batch
            </label>
            <select
              id="hist-batch"
              value={batchId}
              onChange={(e) => {
              const nextId = e.target.value;
              setBatchId(nextId);
              // Clear incompatible specimen detail drawer when dataset changes
              setSpecimenHistory(null);
              onBatchChange?.(nextId);
            }}
              className="rg-input"
              disabled={batches.length === 0}
            >
              {batches.length === 0 ? (
                <option value="">No batches available</option>
              ) : (
                batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.batch_code})
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="hist-issue" className="mb-1 block text-xs font-semibold text-slate-700">
              Data Quality Filter
            </label>
            <select
              id="hist-issue"
              value={issueFilter}
              onChange={(e) => setIssueFilter(e.target.value)}
              className="rg-input"
            >
              <option value="all">All Observations</option>
              <option value="complete">Complete Only</option>
              <option value="missing">Missing Data Flagged</option>
              <option value="duplicate">Duplicate Candidates</option>
            </select>
          </div>
          <div>
            <label htmlFor="hist-sev" className="mb-1 block text-xs font-semibold text-slate-700">
              Demo Severity Tag
            </label>
            <select
              id="hist-sev"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rg-input"
            >
              <option value="">All Demo Tags</option>
              <option value="OBS_DEMO">OBS_DEMO</option>
              <option value="REM_DEMO">REM_DEMO</option>
              <option value="IMR_DEMO">IMR_DEMO</option>
              <option value="UNKNOWN_DEMO">UNKNOWN_DEMO</option>
            </select>
          </div>
        </div>

        {runs.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Successive Synthetic Inspection Runs
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {runs.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-blue-100 bg-white/80 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-blue-700">
                      Run #{r.run_sequence} · {r.division_scope}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {r.inspection_mode}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-500">
                    {new Date(r.run_date).toISOString().slice(0, 10)} · Exposure idx:{" "}
                    <span className="font-mono font-semibold text-rg-ink">
                      {r.exposure_index ?? "—"}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-rg-ink">Defect Observation Records</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Dimensionless illustrative demo indices only — not actual railway measurements or
              statutory limits.
            </p>
          </div>
          <span className="rounded-full bg-rg-blue px-3 py-1 text-xs font-semibold tabular-nums text-rg-blue-accent">
            {observations.length} shown
          </span>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-slate-500">Loading inspection observations…</p>
        ) : observations.length === 0 ? (
          <p className="mt-5 text-sm text-slate-500">No observations matched your filters.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3 py-3">Obs Code</th>
                  <th className="px-3 py-3">Div / Run</th>
                  <th className="px-3 py-3">Specimen</th>
                  <th className="px-3 py-3">Demo Tag</th>
                  <th className="px-3 py-3">Size Idx</th>
                  <th className="px-3 py-3">Amp Idx</th>
                  <th className="px-3 py-3">QA Flags</th>
                  <th className="px-3 py-3 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {observations.map((o) => (
                  <tr key={o.id} className="hover:bg-blue-50/40">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-rg-ink">
                      {o.obs_code}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {o.division_scope} · R{o.run_sequence ?? "?"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-700">
                      {o.specimen_code ?? (
                        <span className="text-amber-700">Unlinked</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          o.severity_label === "IMR_DEMO"
                            ? "bg-rose-100 text-rose-800"
                            : o.severity_label === "REM_DEMO"
                              ? "bg-amber-100 text-amber-800"
                              : o.severity_label === "OBS_DEMO"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {o.severity_label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums font-mono text-slate-700">
                      {o.size_index ?? <span className="text-amber-700">—</span>}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums font-mono text-slate-700">
                      {o.amplitude_index ?? <span className="text-amber-700">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex gap-1">
                        {o.has_missing_data_flag && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Missing
                          </span>
                        )}
                        {o.is_duplicate_flag && (
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                            Duplicate
                          </span>
                        )}
                        {!o.has_missing_data_flag && !o.is_duplicate_flag && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Clean
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      {o.specimen_id ? (
                        <button
                          type="button"
                          onClick={() => void handleInspectSpecimen(o.specimen_id!)}
                          className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
                        >
                          Timeline
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">N/A</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {specimenHistory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="specimen-history-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-sm"
        >
          <div className="rg-glass-strong max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="specimen-history-title" className="text-lg font-bold text-rg-ink">
                  {specimenHistory.specimen.specimen_code}
                </h3>
                <p className="text-xs text-slate-600">
                  {specimenHistory.specimen.specimen_type} ·{" "}
                  {specimenHistory.specimen.division_scope} ·{" "}
                  {specimenHistory.specimen.corridor_label} · Side{" "}
                  {specimenHistory.specimen.rail_side}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSpecimenHistory(null)}
                className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
              >
                Close
              </button>
            </div>

            <p className="mt-3 rounded-xl bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
              {specimenHistory.disclaimer}
            </p>

            <h4 className="mt-5 text-xs font-bold uppercase tracking-wide text-slate-600">
              Longitudinal Observations ({specimenHistory.observations.length})
            </h4>
            <div className="mt-2 space-y-2">
              {specimenHistory.observations.map((obs) => (
                <div
                  key={obs.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/85 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-mono font-semibold text-rg-ink">
                    R{obs.run_sequence ?? "?"} · {obs.obs_code}
                  </span>
                  <span className="tabular-nums font-mono text-slate-700">
                    Size {obs.size_index ?? "—"} · Amp {obs.amplitude_index ?? "—"} ·{" "}
                    {obs.severity_label}
                  </span>
                </div>
              ))}
            </div>

            <h4 className="mt-5 text-xs font-bold uppercase tracking-wide text-slate-600">
              Maintenance History ({specimenHistory.maintenance_records.length})
            </h4>
            <div className="mt-2 space-y-2">
              {specimenHistory.maintenance_records.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3.5 py-2.5 text-xs"
                >
                  <p className="font-semibold text-emerald-950">
                    {m.action_type} · {new Date(m.action_date).toISOString().slice(0, 10)}
                  </p>
                  <p className="mt-0.5 text-emerald-900">{m.outcome_notes}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
