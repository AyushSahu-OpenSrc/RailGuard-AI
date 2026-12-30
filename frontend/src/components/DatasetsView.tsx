import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  deleteDatasetBatch,
  downloadDatasetExport,
  fetchDatasets,
  fetchDivisions,
  generateSyntheticDataset,
} from "../api";
import type { DatasetBatch, UserProfile } from "../types";

interface DatasetsViewProps {
  user: UserProfile;
  onOpenHistory: (batchId: string) => void;
}

export function DatasetsView({ user, onOpenHistory }: DatasetsViewProps) {
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [availableDivs, setAvailableDivs] = useState<string[]>(["NR", "CR"]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canGenerate = user.permissions.includes("datasets:generate");
  const isAdmin = user.permissions.includes("admin:users:write");

  // Generator form state
  const [name, setName] = useState("Synthetic Longitudinal Fixture");
  const [seed, setSeed] = useState(202607);
  const [selectedDivs, setSelectedDivs] = useState<string[]>(["NR", "CR"]);
  const [specimenCount, setSpecimenCount] = useState(8);
  const [runCount, setRunCount] = useState(4);
  const [missingCount, setMissingCount] = useState(3);
  const [dupCount, setDupCount] = useState(2);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, allDivs] = await Promise.all([fetchDatasets(), fetchDivisions()]);
      setBatches(list);
      const scopedDivs = user.division_scopes.includes("*")
        ? allDivs
        : allDivs.filter((d) => user.division_scopes.includes(d));
      const divChoices = scopedDivs.length > 0 ? scopedDivs : allDivs;
      setAvailableDivs(divChoices);
      setSelectedDivs((prev) => {
        const valid = prev.filter((d) => divChoices.includes(d));
        return valid.length > 0 ? valid : divChoices.slice(0, 2);
      });
      setSelectedId((prev) =>
        prev && list.some((b) => b.id === prev) ? prev : (list[0]?.id ?? null),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load dataset batches.");
    } finally {
      setLoading(false);
    }
  }, [user.division_scopes]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const selectedBatch = batches.find((b) => b.id === selectedId) ?? null;
  const qa = selectedBatch?.quality_summary_json ?? {};

  function toggleDivision(code: string) {
    setSelectedDivs((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (selectedDivs.length === 0) {
      setError("Select at least one authorized division scope.");
      return;
    }
    setBusy(true);
    try {
      const created = await generateSyntheticDataset({
        name: name.trim(),
        random_seed: seed,
        division_scopes: selectedDivs,
        specimen_count: specimenCount,
        run_count: runCount,
        missing_value_count: missingCount,
        duplicate_record_count: dupCount,
      });
      setNotice(
        `Generated synthetic batch ${created.batch_code} (${created.record_count} observations, seed ${created.random_seed}).`,
      );
      await loadBatches();
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Synthetic dataset generation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(batch: DatasetBatch, format: "csv" | "json") {
    setError(null);
    setBusy(true);
    try {
      await downloadDatasetExport(batch.id, batch.batch_code, format);
      setNotice(`Exported ${batch.batch_code} as ${format.toUpperCase()} with provenance tags.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(batch: DatasetBatch) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await deleteDatasetBatch(batch.id);
      setNotice(res.message);
      await loadBatches();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete batch.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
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

      {canGenerate && (
        <section className="rg-glass rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-rg-ink">
                Synthetic USFD Dataset Generator
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Create reproducible fictional research fixtures using virtual specimen codes and
                dimensionless demo indices — never real railway measurements.
              </p>
            </div>
            <span className="rounded-full bg-rg-lavender px-3 py-1 text-xs font-semibold text-rg-lavender-accent">
              Seeded & Reproducible
            </span>
          </div>

          <form onSubmit={handleGenerate} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label htmlFor="gen-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Batch Name
              </label>
              <input
                id="gen-name"
                type="text"
                minLength={3}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rg-input"
                required
              />
            </div>

            <div>
              <label htmlFor="gen-seed" className="mb-1 block text-xs font-semibold text-slate-700">
                Random Seed
              </label>
              <input
                id="gen-seed"
                type="number"
                min={0}
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="rg-input font-mono"
                required
              />
            </div>

            <div>
              <label htmlFor="gen-specimens" className="mb-1 block text-xs font-semibold text-slate-700">
                Virtual Specimens
              </label>
              <input
                id="gen-specimens"
                type="number"
                min={2}
                max={40}
                value={specimenCount}
                onChange={(e) => setSpecimenCount(Number(e.target.value))}
                className="rg-input tabular-nums"
                required
              />
            </div>

            <div>
              <label htmlFor="gen-runs" className="mb-1 block text-xs font-semibold text-slate-700">
                Successive Runs
              </label>
              <input
                id="gen-runs"
                type="number"
                min={2}
                max={12}
                value={runCount}
                onChange={(e) => setRunCount(Number(e.target.value))}
                className="rg-input tabular-nums"
                required
              />
            </div>

            <div>
              <label htmlFor="gen-missing" className="mb-1 block text-xs font-semibold text-slate-700">
                Injected Missing Values
              </label>
              <input
                id="gen-missing"
                type="number"
                min={0}
                max={20}
                value={missingCount}
                onChange={(e) => setMissingCount(Number(e.target.value))}
                className="rg-input tabular-nums"
                required
              />
            </div>

            <div>
              <label htmlFor="gen-dups" className="mb-1 block text-xs font-semibold text-slate-700">
                Injected Duplicates
              </label>
              <input
                id="gen-dups"
                type="number"
                min={0}
                max={15}
                value={dupCount}
                onChange={(e) => setDupCount(Number(e.target.value))}
                className="rg-input tabular-nums"
                required
              />
            </div>

            <div className="flex flex-col justify-end">
              <button type="submit" disabled={busy} className="rg-btn-primary w-full">
                {busy ? "Generating…" : "Generate Synthetic Batch"}
              </button>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <p className="mb-2 text-xs font-semibold text-slate-700">
                Authorized Division Scopes
              </p>
              <div className="flex flex-wrap gap-2">
                {availableDivs.map((div) => {
                  const active = selectedDivs.includes(div);
                  return (
                    <button
                      key={div}
                      type="button"
                      onClick={() => toggleDivision(div)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? "bg-blue-600 text-white"
                          : "border border-slate-200 bg-white text-slate-700 hover:bg-blue-50"
                      }`}
                    >
                      {div}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        <section className="rg-glass rounded-2xl p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-rg-ink">Dataset Batches</h2>
            <button
              type="button"
              onClick={() => void loadBatches()}
              className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <p className="mt-5 text-sm text-slate-500">Loading dataset batches…</p>
          ) : batches.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-600">
              No synthetic batches exist in your authorized division scope yet.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {batches.map((b) => {
                const selected = b.id === selectedId;
                const pct = Number(b.quality_summary_json?.completeness_pct ?? 0);
                return (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-4 transition ${
                      selected
                        ? "border-blue-300 bg-blue-50/70 shadow-sm"
                        : "border-slate-200/80 bg-white/80 hover:border-blue-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setSelectedId(b.id)}
                          className="text-left text-sm font-bold text-rg-ink hover:text-blue-700"
                        >
                          {b.name}
                        </button>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {b.batch_code} · Seed {b.random_seed ?? "n/a"} · {b.record_count} obs
                        </p>
                      </div>
                      <span className="rounded-full bg-rg-lavender px-2.5 py-0.5 text-[11px] font-semibold uppercase text-rg-lavender-accent">
                        {b.data_source_type}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {b.division_scopes.map((d) => (
                          <span
                            key={d}
                            className="rounded-full bg-rg-blue px-2 py-0.5 text-[11px] font-semibold text-rg-blue-accent"
                          >
                            {d}
                          </span>
                        ))}
                        <span className="rounded-full bg-rg-mint px-2 py-0.5 text-[11px] font-semibold text-rg-mint-accent">
                          {pct.toFixed(1)}% complete
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenHistory(b.id)}
                          className="rg-btn-secondary !px-2.5 !py-1 !text-xs"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleExport(b, "csv")}
                          className="rg-btn-secondary !px-2.5 !py-1 !text-xs"
                        >
                          CSV
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleExport(b, "json")}
                          className="rg-btn-secondary !px-2.5 !py-1 !text-xs"
                        >
                          JSON
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(b)}
                            className="rg-btn-danger !px-2.5 !py-1"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-5 lg:col-span-5">
          <section className="rg-glass rounded-2xl p-6">
            <h2 className="text-base font-bold text-rg-ink">Dataset Provenance</h2>
            {!selectedBatch ? (
              <p className="mt-3 text-sm text-slate-500">Select a batch to view provenance.</p>
            ) : (
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Batch Code</span>
                  <span className="font-mono font-semibold text-rg-ink">
                    {selectedBatch.batch_code}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Source Type</span>
                  <span className="rounded-full bg-rg-lavender px-2 py-0.5 font-semibold uppercase text-rg-lavender-accent">
                    {selectedBatch.data_source_type}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Schema / Generator</span>
                  <span className="font-mono text-slate-700">
                    v{selectedBatch.schema_version} / v{selectedBatch.generator_version}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Random Seed</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {selectedBatch.random_seed ?? "n/a"}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Units</span>
                  <span className="font-medium text-slate-700">Dimensionless demo indices</span>
                </div>
                <p className="rounded-xl bg-amber-50/90 p-3 text-[11px] leading-relaxed text-amber-900">
                  {selectedBatch.disclaimer}
                </p>
              </div>
            )}
          </section>

          <section className="rg-glass rounded-2xl p-6">
            <h2 className="text-base font-bold text-rg-ink">Data Quality Validation</h2>
            {!selectedBatch ? (
              <p className="mt-3 text-sm text-slate-500">Select a batch to inspect QA metrics.</p>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <div className="mb-1 flex justify-between text-xs font-semibold">
                    <span className="text-slate-600">Complete Observations</span>
                    <span className="tabular-nums text-emerald-700">
                      {Number(qa.completeness_pct ?? 0).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200/75">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.min(100, Number(qa.completeness_pct ?? 0))}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-white/80 p-3">
                    <p className="text-slate-500">Total Obs</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-rg-ink">
                      {qa.total_observations ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/80 p-3">
                    <p className="text-emerald-700">Snapshots</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-900">
                      {qa.historical_snapshots_count ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 p-3">
                    <p className="text-amber-700">Missing Size / Amp</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-amber-900">
                      {(qa.missing_size_count ?? 0) + (qa.missing_amplitude_count ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-violet-50/80 p-3">
                    <p className="text-violet-700">Duplicates / Unlinked</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-violet-900">
                      {(qa.duplicate_candidate_count ?? 0) + (qa.unlinked_specimen_count ?? 0)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
