import { type DragEvent, type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  commitImportJob,
  downloadImportErrorCsv,
  downloadSampleImportCsv,
  fetchDivisions,
  fetchHistoricalSummary,
  fetchImportJobDetail,
  fetchImportJobs,
  revalidateImportJob,
  submitManualObservation,
  uploadImportPreview,
} from "../api";
import type {
  HistoricalComparisonGroup,
  ImportJobDetail,
  ImportJobSummary,
  UserProfile,
} from "../types";
import { UploadIcon } from "./Icons";

interface HistoricalImportViewProps {
  user: UserProfile;
  onBatchCommitted: (batchId: string) => void;
}

type ImportTab = "upload" | "manual" | "history" | "foundation";

const STATUS_PILL: Record<string, string> = {
  COMMITTED: "bg-rg-mint text-rg-mint-accent",
  VALIDATED: "bg-rg-blue text-rg-blue-accent",
  PREVIEWED: "bg-rg-lavender text-rg-lavender-accent",
  REJECTED: "bg-rose-100 text-rose-800",
  FAILED_ROLLED_BACK: "bg-rose-100 text-rose-800",
};

const READY_PILL: Record<string, string> = {
  READY_FOR_PHASE_07: "bg-rg-mint text-rg-mint-accent",
  NEEDS_QA_REVIEW: "bg-amber-100 text-amber-800",
  MISSING_GAPS: "bg-rg-blue text-rg-blue-accent",
  TIMESTAMP_INVERSION: "bg-rose-100 text-rose-800",
  UNLINKED_ASSET: "bg-violet-100 text-violet-800",
};

export function HistoricalImportView({ user, onBatchCommitted }: HistoricalImportViewProps) {
  const canWrite = user.permissions.includes("datasets:generate");
  const [tab, setTab] = useState<ImportTab>(canWrite ? "upload" : "history");

  const [divisions, setDivisions] = useState<string[]>(["NR", "CR"]);
  const [division, setDivision] = useState("NR");
  const [dragging, setDragging] = useState(false);
  const [activeJob, setActiveJob] = useState<ImportJobDetail | null>(null);
  const [mappingDraft, setMappingDraft] = useState<Record<string, string>>({});
  const [commitBatchName, setCommitBatchName] = useState("Imported Synthetic Batch");
  const [allowWarnings, setAllowWarnings] = useState(true);

  const [jobs, setJobs] = useState<ImportJobSummary[]>([]);
  const [inspectedJob, setInspectedJob] = useState<ImportJobDetail | null>(null);
  const [groups, setGroups] = useState<HistoricalComparisonGroup[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual entry state
  const [mObsCode, setMObsCode] = useState("MAN-001");
  const [mRunCode, setMRunCode] = useState("RUN-MAN-01");
  const [mSeq, setMSeq] = useState(1);
  const [mDate, setMDate] = useState("2025-06-15");
  const [mSpecimen, setMSpecimen] = useState("VR-MAN-01");
  const [mChainage, setMChainage] = useState(102.5);
  const [mSize, setMSize] = useState("24.5");
  const [mAmp, setMAmp] = useState("41.2");

  const loadDivisionsAndHistory = useCallback(async () => {
    try {
      const [divs, jobList, histGroups] = await Promise.all([
        fetchDivisions(),
        fetchImportJobs(),
        fetchHistoricalSummary(),
      ]);
      const allowed = user.division_scopes.includes("*")
        ? divs
        : divs.filter((d) => user.division_scopes.includes(d));
      const choices = allowed.length > 0 ? allowed : divs;
      setDivisions(choices);
      setDivision((prev) => (choices.includes(prev) ? prev : (choices[0] ?? "NR")));
      setJobs(jobList);
      setGroups(histGroups);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load import data.");
    }
  }, [user.division_scopes]);

  useEffect(() => {
    void loadDivisionsAndHistory();
  }, [loadDivisionsAndHistory]);

  async function processFile(file: File) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const detail = await uploadImportPreview(file, division);
      setActiveJob(detail);
      setMappingDraft(detail.field_mapping_json);
      setCommitBatchName(`Imported: ${file.name.replace(/\.[^.]+$/, "")}`);
      setNotice(
        `Parsed ${detail.total_rows} row(s) from ${detail.filename}. Review mapping and validation before committing.`,
      );
      await loadDivisionsAndHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload preview failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  async function handleRevalidate() {
    if (!activeJob) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await revalidateImportJob(activeJob.id, mappingDraft);
      setActiveJob(updated);
      setNotice(
        updated.error_rows === 0
          ? "Validation passed with zero blocking errors. Ready to commit."
          : `Validation found ${updated.error_rows} row(s) with blocking errors.`,
      );
      await loadDivisionsAndHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Validation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (!activeJob) return;
    setBusy(true);
    setError(null);
    try {
      const batch = await commitImportJob(activeJob.id, commitBatchName.trim(), allowWarnings);
      setNotice(`Committed atomically to batch ${batch.batch_code} (${batch.record_count} rows).`);
      setActiveJob(null);
      await loadDivisionsAndHistory();
      onBatchCommitted(batch.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Commit failed (rolled back).");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const batch = await submitManualObservation({
        obs_code: mObsCode.trim(),
        division_scope: division,
        run_code: mRunCode.trim(),
        run_sequence: mSeq,
        run_date: mDate,
        specimen_code: mSpecimen.trim() || null,
        chainage_index: mChainage,
        zone_label: "HEAD",
        defect_family: "TRANSVERSE_SIM",
        severity_label: mSize ? "OBS_DEMO" : "UNKNOWN_DEMO",
        size_index: mSize.trim() === "" ? null : Number(mSize),
        amplitude_index: mAmp.trim() === "" ? null : Number(mAmp),
        unit_system: "dimensionless",
        batch_name: `Manual Entry ${mRunCode.trim()}`,
      });
      setNotice(`Saved manual research observation in batch ${batch.batch_code}.`);
      setMObsCode(`MAN-${Math.floor(100 + Math.random() * 899)}`);
      await loadDivisionsAndHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Manual entry rejected.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInspectJob(jobId: string) {
    setError(null);
    try {
      const detail = await fetchImportJobDetail(jobId);
      setInspectedJob(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load job report.");
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <div className="rg-glass flex flex-wrap gap-1.5 rounded-2xl p-1.5">
        {canWrite && (
          <>
            <button
              type="button"
              onClick={() => setTab("upload")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === "upload" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-white/60"
              }`}
            >
              Upload & Preview
            </button>
            <button
              type="button"
              onClick={() => setTab("manual")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === "manual" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-white/60"
              }`}
            >
              Manual Entry
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === "history" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-white/60"
          }`}
        >
          Validation & History ({jobs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("foundation")}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === "foundation" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-white/60"
          }`}
        >
          Historical Foundation ({groups.length})
        </button>
      </div>

      {tab === "upload" && canWrite && (
        <div className="space-y-5">
          <section className="rg-glass rounded-2xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-rg-ink">
                  Secure USFD Dataset Upload (CSV · XLSX · JSON)
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Max 2 MB, 2,000 rows. Sensitive GPS/PII columns are automatically blocked.
                  Missing engineering values are preserved as NULL — never fabricated.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void downloadSampleImportCsv()}
                className="rg-btn-secondary !text-xs"
              >
                Download Sample CSV
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label htmlFor="imp-div" className="text-xs font-semibold text-slate-700">
                Target Division Scope:
              </label>
              <select
                id="imp-div"
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="rg-input !w-28 !py-1.5"
              >
                {divisions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
                dragging
                  ? "border-blue-500 bg-blue-50/80"
                  : "border-blue-200 bg-white/60 hover:border-blue-300"
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                <UploadIcon className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-rg-ink">
                Drag and drop a synthetic CSV, XLSX, or JSON file here
              </p>
              <p className="mt-1 text-xs text-slate-500">or choose a file from your device</p>
              <label className="rg-btn-primary mt-4 cursor-pointer !text-xs">
                {busy ? "Processing…" : "Choose File"}
                <input
                  type="file"
                  accept=".csv,.xlsx,.json"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void processFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </section>

          {activeJob && (
            <section className="rg-glass space-y-5 rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-rg-ink">
                      Preview & Field Mapping — {activeJob.filename}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_PILL[activeJob.status] ?? "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {activeJob.status}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    {activeJob.job_code} · SHA-256: {activeJob.file_sha256.slice(0, 16)}… ·{" "}
                    {activeJob.total_rows} rows · {activeJob.valid_rows} valid ·{" "}
                    {activeJob.error_rows} errors · {activeJob.warning_rows} warnings
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadImportErrorCsv(activeJob.id, activeJob.job_code)}
                  className="rg-btn-secondary !text-xs"
                >
                  Export Validation CSV
                </button>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {activeJob.canonical_fields.map((field) => (
                  <div key={field} className="rounded-xl bg-white/80 p-2.5">
                    <label
                      htmlFor={`map-${field}`}
                      className="mb-1 block font-mono text-[11px] font-semibold text-slate-600"
                    >
                      {field}
                    </label>
                    <select
                      id={`map-${field}`}
                      value={mappingDraft[field] ?? ""}
                      onChange={(e) =>
                        setMappingDraft((prev) => ({ ...prev, [field]: e.target.value }))
                      }
                      className="rg-input !py-1.5 !text-xs"
                    >
                      <option value="">(Unmapped)</option>
                      {activeJob.source_columns_json.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {activeJob.errors.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4">
                  <p className="text-xs font-bold text-amber-950">
                    Validation Findings ({activeJob.errors.length})
                  </p>
                  <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto text-xs">
                    {activeJob.errors.slice(0, 30).map((err) => (
                      <div key={err.id} className="flex flex-wrap gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            err.severity === "ERROR"
                              ? "bg-rose-200 text-rose-900"
                              : "bg-amber-200 text-amber-900"
                          }`}
                        >
                          {err.severity}
                        </span>
                        <span className="font-mono text-slate-600">Row {err.row_number}</span>
                        <span className="font-mono font-semibold text-rg-ink">{err.error_code}</span>
                        <span className="text-slate-700">{err.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl bg-white/75 p-4">
                <div className="flex flex-1 flex-wrap items-end gap-3">
                  <div className="min-w-[220px] flex-1">
                    <label htmlFor="commit-name" className="mb-1 block text-xs font-semibold text-slate-700">
                      Destination Dataset Batch Name
                    </label>
                    <input
                      id="commit-name"
                      value={commitBatchName}
                      onChange={(e) => setCommitBatchName(e.target.value)}
                      className="rg-input"
                    />
                  </div>
                  <label className="mb-2 flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={allowWarnings}
                      onChange={(e) => setAllowWarnings(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    Allow warnings (missing/dup preserved)
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevalidate()}
                    className="rg-btn-secondary"
                  >
                    Re-Validate
                  </button>
                  <button
                    type="button"
                    disabled={busy || activeJob.error_rows > 0}
                    onClick={() => void handleCommit()}
                    className="rg-btn-primary"
                  >
                    Commit Import
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "manual" && canWrite && (
        <section className="rg-glass rounded-2xl p-6">
          <h2 className="text-base font-bold text-rg-ink">Manual Research Observation Entry</h2>
          <p className="mt-1 text-xs text-slate-600">
            Validated through the exact same schema, provenance, and ABAC pipeline as file uploads.
          </p>
          <form onSubmit={handleManualSubmit} className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="m-obs" className="mb-1 block text-xs font-semibold text-slate-700">
                Obs Code
              </label>
              <input id="m-obs" value={mObsCode} onChange={(e) => setMObsCode(e.target.value)} className="rg-input font-mono" required />
            </div>
            <div>
              <label htmlFor="m-div" className="mb-1 block text-xs font-semibold text-slate-700">
                Division Scope
              </label>
              <select id="m-div" value={division} onChange={(e) => setDivision(e.target.value)} className="rg-input">
                {divisions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="m-run" className="mb-1 block text-xs font-semibold text-slate-700">
                Run Code
              </label>
              <input id="m-run" value={mRunCode} onChange={(e) => setMRunCode(e.target.value)} className="rg-input font-mono" required />
            </div>
            <div>
              <label htmlFor="m-seq" className="mb-1 block text-xs font-semibold text-slate-700">
                Run Sequence
              </label>
              <input id="m-seq" type="number" min={1} value={mSeq} onChange={(e) => setMSeq(Number(e.target.value))} className="rg-input tabular-nums" required />
            </div>
            <div>
              <label htmlFor="m-date" className="mb-1 block text-xs font-semibold text-slate-700">
                Inspection Date (ISO)
              </label>
              <input id="m-date" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} className="rg-input" required />
            </div>
            <div>
              <label htmlFor="m-spec" className="mb-1 block text-xs font-semibold text-slate-700">
                Virtual Specimen Code
              </label>
              <input id="m-spec" value={mSpecimen} onChange={(e) => setMSpecimen(e.target.value)} className="rg-input font-mono" />
            </div>
            <div>
              <label htmlFor="m-ch" className="mb-1 block text-xs font-semibold text-slate-700">
                Chainage Index
              </label>
              <input id="m-ch" type="number" step="0.01" value={mChainage} onChange={(e) => setMChainage(Number(e.target.value))} className="rg-input font-mono" required />
            </div>
            <div>
              <label htmlFor="m-size" className="mb-1 block text-xs font-semibold text-slate-700">
                Size Index (optional)
              </label>
              <input id="m-size" type="number" step="0.01" value={mSize} onChange={(e) => setMSize(e.target.value)} className="rg-input font-mono" placeholder="Leave blank for NULL" />
            </div>
            <div>
              <label htmlFor="m-amp" className="mb-1 block text-xs font-semibold text-slate-700">
                Amplitude Index (optional)
              </label>
              <input id="m-amp" type="number" step="0.01" value={mAmp} onChange={(e) => setMAmp(e.target.value)} className="rg-input font-mono" />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={busy} className="rg-btn-primary w-full">
                {busy ? "Saving…" : "Submit Manual Entry"}
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === "history" && (
        <section className="rg-glass rounded-2xl p-6">
          <h2 className="text-base font-bold text-rg-ink">Import Job History & Error Reports</h2>
          {jobs.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No import jobs recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3">Job Code</th>
                    <th className="px-3.5 py-3">File / Format</th>
                    <th className="px-3.5 py-3">Status</th>
                    <th className="px-3.5 py-3">Rows</th>
                    <th className="px-3.5 py-3">Errors / Warn</th>
                    <th className="px-3.5 py-3 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobs.map((j) => (
                    <tr key={j.id} className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-rg-ink">{j.job_code}</td>
                      <td className="px-3.5 py-2.5 text-slate-700">
                        {j.filename} <span className="uppercase text-slate-400">({j.file_format})</span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_PILL[j.status] ?? "bg-slate-100 text-slate-700"}`}>
                          {j.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">{j.total_rows}</td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">
                        {j.error_rows} / {j.warning_rows}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                        <button type="button" onClick={() => void handleInspectJob(j.id)} className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]">
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {inspectedJob && (
            <div className="mt-5 rounded-2xl border border-blue-100 bg-white/85 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-rg-ink">
                  Report: {inspectedJob.job_code} ({inspectedJob.filename})
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void downloadImportErrorCsv(inspectedJob.id, inspectedJob.job_code)}
                    className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
                  >
                    Download CSV
                  </button>
                  <button type="button" onClick={() => setInspectedJob(null)} className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]">
                    Close
                  </button>
                </div>
              </div>
              {inspectedJob.errors.length === 0 ? (
                <p className="mt-2 text-emerald-700">No errors or warnings recorded.</p>
              ) : (
                <div className="mt-2 space-y-1">
                  {inspectedJob.errors.slice(0, 20).map((e) => (
                    <p key={e.id} className="text-slate-700">
                      <strong>[{e.severity}] Row {e.row_number}</strong> {e.error_code}: {e.message}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {tab === "foundation" && (
        <section className="rg-glass rounded-2xl p-6">
          <h2 className="text-base font-bold text-rg-ink">
            Historical Comparison Foundation (Phase 07 Readiness)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Successive observations grouped chronologically by virtual specimen/asset with gap,
            duplicate, and timestamp-inversion detection.
          </p>
          {groups.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No longitudinal observations available yet. Import or generate a dataset first.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3">Tracking Key</th>
                    <th className="px-3.5 py-3">Division</th>
                    <th className="px-3.5 py-3">Runs</th>
                    <th className="px-3.5 py-3">Obs</th>
                    <th className="px-3.5 py-3">Miss / Dup</th>
                    <th className="px-3.5 py-3">Readiness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {groups.map((g) => (
                    <tr key={`${g.division_scope}-${g.tracking_key}`} className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-rg-ink">{g.tracking_key}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">{g.division_scope}</td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {g.run_sequences.map((s) => `R${s}`).join(", ")}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">{g.observation_count}</td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">
                        {g.missing_value_count} / {g.duplicate_count}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${READY_PILL[g.readiness_status] ?? "bg-slate-100 text-slate-700"}`}>
                          {g.readiness_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
