import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  ApiError,
  benchmarkMatchingAlgorithms,
  downloadComparisonExport,
  fetchBatchRuns,
  fetchComparisonDetail,
  fetchComparisons,
  fetchDatasets,
  reviewMatchItem,
  runInspectionComparison,
} from "../api";
import { ChartIcon, TableIcon } from "./Icons";
import { TabBar } from "./ui";
import type {
  BenchmarkResponse,
  ComparisonDetail,
  ComparisonSummary,
  DatasetBatch,
  InspectionRun,
  MatchAlgorithm,
  UserProfile,
} from "../types";

interface ComparisonDashboardViewProps {
  user: UserProfile;
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
}

type CompTab = "compare" | "charts" | "review" | "history";

const MATCH_PILL: Record<string, string> = {
  MATCHED: "bg-rg-mint text-rg-mint-accent",
  CONFIRMED_MANUAL: "bg-emerald-200/80 text-emerald-900",
  AMBIGUOUS_REVIEW_REQUIRED: "bg-amber-100 text-amber-800",
  NEW_OBSERVATION: "bg-rg-blue text-rg-blue-accent",
  MISSING_FROM_TARGET: "bg-rg-lavender text-rg-lavender-accent",
  REJECTED_MANUAL: "bg-rose-100 text-rose-800",
};

export function ComparisonDashboardView({
  user,
  initialBatchId = null,
  onBatchChange,
}: ComparisonDashboardViewProps) {
  const canReview = user.permissions.includes("review:write");
  const [tab, setTab] = useState<CompTab>("compare");
  const [benchViewMode, setBenchViewMode] = useState<"chart" | "table">("chart");

  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [runs, setRuns] = useState<InspectionRun[]>([]);
  const [baselineRunId, setBaselineRunId] = useState("");
  const [targetRunId, setTargetRunId] = useState("");
  const [algorithm, setAlgorithm] = useState<MatchAlgorithm>("OPTIMAL_HUNGARIAN");
  const [tolerance, setTolerance] = useState(1.5);

  const [detail, setDetail] = useState<ComparisonDetail | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [history, setHistory] = useState<ComparisonSummary[]>([]);
  const [rationales, setRationales] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const list = await fetchComparisons();
      setHistory(list);
    } catch {
      // handled silently on init
    }
  }, []);

  useEffect(() => {
    Promise.all([fetchDatasets(), fetchComparisons()])
      .then(([dsList, compList]) => {
        setBatches(dsList);
        setHistory(compList);
        const chosen =
          initialBatchId && dsList.some((b) => b.id === initialBatchId)
            ? initialBatchId
            : (dsList[0]?.id ?? "");
        if (chosen) {
          setBatchId(chosen);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load datasets.");
      });
  }, [initialBatchId]);

  useEffect(() => {
    if (!batchId) return;
    fetchBatchRuns(batchId)
      .then((runList) => {
        setRuns(runList);
        if (runList.length >= 2) {
          setBaselineRunId(runList[0]!.id);
          setTargetRunId(runList[1]!.id);
        } else {
          setBaselineRunId(runList[0]?.id ?? "");
          setTargetRunId("");
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load runs.");
      });
  }, [batchId]);

  async function handleRun() {
    if (!baselineRunId || !targetRunId) {
      setError("Select two different inspection runs to compare.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const [res, bench] = await Promise.all([
        runInspectionComparison({
          baseline_run_id: baselineRunId,
          target_run_id: targetRunId,
          algorithm,
          chainage_tolerance: tolerance,
          ambiguity_margin: 0.08,
        }),
        benchmarkMatchingAlgorithms({
          baseline_run_id: baselineRunId,
          target_run_id: targetRunId,
          chainage_tolerance: tolerance,
          ambiguity_margin: 0.08,
        }),
      ]);
      setDetail(res);
      setBenchmark(bench);
      setNotice(`Executed comparison ${res.comparison_code} using ${res.algorithm}.`);
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(itemId: string, decision: "CONFIRMED" | "REJECTED") {
    if (!detail) return;
    const rationale = (rationales[itemId] ?? "").trim();
    if (rationale.length < 3) {
      setError("Enter a brief rationale (at least 3 characters) before recording your decision.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await reviewMatchItem(detail.id, itemId, { decision, rationale });
      setDetail(updated);
      setNotice(`Recorded human review decision: ${decision}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Review submission failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenHistory(id: string) {
    setBusy(true);
    setError(null);
    try {
      const loaded = await fetchComparisonDetail(id);
      setDetail(loaded);
      setTab("compare");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load comparison.");
    } finally {
      setBusy(false);
    }
  }

  const sizeChartData = useMemo(() => {
    if (!detail) return [];
    return detail.items
      .filter((it) => it.baseline_obs && it.target_obs)
      .slice(0, 12)
      .map((it) => ({
        label: it.baseline_obs?.specimen_code?.slice(-6) ?? it.baseline_obs?.obs_code.slice(-6) ?? "Pair",
        baseline: it.baseline_obs?.size_index ?? 0,
        target: it.target_obs?.size_index ?? 0,
        confidence: Math.round(it.confidence_score * 100),
      }));
  }, [detail]);

  const benchmarkChartData = useMemo(() => {
    if (!benchmark) return [];
    return benchmark.entries.map((e) => ({
      algorithm: e.algorithm.replace("_", " "),
      Precision: Math.round(e.precision * 100),
      Recall: Math.round(e.recall * 100),
      F1: Math.round(e.f1_score * 100),
      FalseMatch: Math.round(e.false_match_rate * 100),
    }));
  }, [benchmark]);

  const reviewItems = useMemo(() => {
    if (!detail) return [];
    return detail.items.filter(
      (i) =>
        i.match_status === "AMBIGUOUS_REVIEW_REQUIRED" ||
        i.review_decision !== "PENDING" ||
        i.is_duplicate_involved ||
        i.inconsistent_asset_ref,
    );
  }, [detail]);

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

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-rg-ink">
              Run-on-Run Comparison Selector
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Dimensionless synthetic record linkage comparing Exact ID, Greedy Proximity, and
              Optimal Hungarian assignment. Ambiguous pairs require human review.
            </p>
          </div>
          <span className="rounded-full bg-rg-lavender px-3 py-1 text-xs font-semibold text-rg-lavender-accent">
            Synthetic Benchmark Only
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="cmp-batch" className="mb-1 block text-xs font-semibold text-slate-700">
              Dataset Batch
            </label>
            <select
              id="cmp-batch"
              value={batchId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchId(nextId);
                setDetail(null);
                setBenchmark(null);
                onBatchChange?.(nextId);
              }}
              className="rg-input"
              disabled={batches.length === 0}
            >
              {batches.length === 0 ? (
                <option value="">No batches</option>
              ) : (
                batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="cmp-base" className="mb-1 block text-xs font-semibold text-slate-700">
              Baseline Run
            </label>
            <select
              id="cmp-base"
              value={baselineRunId}
              onChange={(e) => setBaselineRunId(e.target.value)}
              className="rg-input"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  R{r.run_sequence} · {r.division_scope} ({r.run_code.slice(-8)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cmp-tgt" className="mb-1 block text-xs font-semibold text-slate-700">
              Target Run
            </label>
            <select
              id="cmp-tgt"
              value={targetRunId}
              onChange={(e) => setTargetRunId(e.target.value)}
              className="rg-input"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  R{r.run_sequence} · {r.division_scope} ({r.run_code.slice(-8)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cmp-algo" className="mb-1 block text-xs font-semibold text-slate-700">
              Matching Algorithm
            </label>
            <select
              id="cmp-algo"
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as MatchAlgorithm)}
              className="rg-input"
            >
              <option value="OPTIMAL_HUNGARIAN">OPTIMAL_HUNGARIAN</option>
              <option value="GREEDY_PROXIMITY">GREEDY_PROXIMITY</option>
              <option value="EXACT_ID">EXACT_ID</option>
            </select>
          </div>
          <div>
            <label htmlFor="cmp-tol" className="mb-1 block text-xs font-semibold text-slate-700">
              Chainage Tol. (idx)
            </label>
            <input
              id="cmp-tol"
              type="number"
              step="0.1"
              min={0.1}
              max={20}
              value={tolerance}
              onChange={(e) => setTolerance(Number(e.target.value))}
              className="rg-input font-mono"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || !baselineRunId || !targetRunId}
            onClick={() => void handleRun()}
            className="rg-btn-primary"
          >
            {busy ? "Running…" : "Run Comparison & Benchmark"}
          </button>
          {detail && (
            <>
              <button
                type="button"
                onClick={() => void downloadComparisonExport(detail.id, detail.comparison_code, "csv")}
                className="rg-btn-secondary !text-xs"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => void downloadComparisonExport(detail.id, detail.comparison_code, "json")}
                className="rg-btn-secondary !text-xs"
              >
                Export JSON
              </button>
            </>
          )}
        </div>
      </section>

      <TabBar<CompTab>
        ariaLabel="Comparison sections"
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: "compare", label: "Side-by-Side Results" },
          { id: "charts", label: "Charts & Benchmark" },
          { id: "review", label: `Human Review Queue (${reviewItems.length})` },
          { id: "history", label: `History (${history.length})` },
        ]}
      />

      {tab === "compare" && (
        <section className="rg-glass rounded-2xl p-6">
          {!detail ? (
            <p className="text-sm text-slate-600">
              Select a synthetic dataset batch and two inspection runs above, then click{" "}
              <strong>Run Comparison & Benchmark</strong>.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-emerald-50/85 p-3.5 text-xs">
                  <p className="text-emerald-700">Matched</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-950">
                    {detail.summary_json.matched_count ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50/85 p-3.5 text-xs">
                  <p className="text-amber-700">Ambiguous (Review)</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums text-amber-950">
                    {detail.summary_json.ambiguous_count ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-blue-50/85 p-3.5 text-xs">
                  <p className="text-blue-700">New Observations</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums text-blue-950">
                    {detail.summary_json.new_count ?? 0}
                  </p>
                </div>
                <div className="rounded-xl bg-violet-50/85 p-3.5 text-xs">
                  <p className="text-violet-700">Missing from Target</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums text-violet-950">
                    {detail.summary_json.missing_count ?? 0}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
                <table className="min-w-full text-left text-[11px]">
                  <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-2.5 py-2.5">Baseline</th>
                      <th className="px-2.5 py-2.5">Target</th>
                      <th className="px-2.5 py-2.5">Status</th>
                      <th className="px-2.5 py-2.5">Conf.</th>
                      <th className="px-2.5 py-2.5">Δ Size</th>
                      <th className="px-2.5 py-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.items.map((it) => (
                      <tr key={it.id} className="hover:bg-blue-50/40">
                        <td className="px-2.5 py-2 font-mono text-slate-700">
                          {it.baseline_obs ? (
                            <div>
                              <p>{it.baseline_obs.obs_code}</p>
                              <p className="text-[10px] text-slate-500">idx {it.baseline_obs.size_index ?? "—"}</p>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-slate-700">
                          {it.target_obs ? (
                            <div>
                              <p>{it.target_obs.obs_code}</p>
                              <p className="text-[10px] text-slate-500">idx {it.target_obs.size_index ?? "—"}</p>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${MATCH_PILL[it.match_status] ?? "bg-slate-100 text-slate-700"}`}>
                            {it.match_status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-slate-700">
                          {Math.round(it.confidence_score * 100)}%
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 font-mono tabular-nums text-slate-700">
                          {it.size_delta !== null ? (it.size_delta >= 0 ? `+${it.size_delta}` : it.size_delta) : "—"}
                        </td>
                        <td className="min-w-[180px] px-2.5 py-2 text-slate-600">{it.reason_text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "charts" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rg-glass rounded-2xl p-6">
            <h3 className="text-sm font-bold text-rg-ink">
              Baseline vs Target Size Index (Dimensionless)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">Matched synthetic observation pairs</p>
            <div className="mt-4 h-64 w-full">
              {sizeChartData.length === 0 ? (
                <p className="text-sm text-slate-500">Run a comparison first to populate chart.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sizeChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(255,255,255,0.95)",
                        border: "1px solid #BFDBFE",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="baseline"
                      name="Baseline"
                      fill="#93C5FD"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="target"
                      name="Target"
                      fill="#C4B5FD"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          <section className="rg-glass rounded-2xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-rg-ink">
                  3-Algorithm Synthetic Benchmark (%)
                </h3>
                <p className="mt-0.5 text-xs text-rg-muted">
                  SYNTHETIC EVALUATION ONLY — not real-world railway accuracy
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-white/85 p-0.5">
                <button
                  type="button"
                  aria-label="Benchmark chart view"
                  aria-pressed={benchViewMode === "chart"}
                  onClick={() => setBenchViewMode("chart")}
                  className={`rounded-lg p-1.5 transition ${
                    benchViewMode === "chart"
                      ? "bg-rg-blue/70 text-blue-900"
                      : "text-rg-muted hover:text-rg-ink"
                  }`}
                >
                  <ChartIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Benchmark table view"
                  aria-pressed={benchViewMode === "table"}
                  onClick={() => setBenchViewMode("table")}
                  className={`rounded-lg p-1.5 transition ${
                    benchViewMode === "table"
                      ? "bg-rg-blue/70 text-blue-900"
                      : "text-rg-muted hover:text-rg-ink"
                  }`}
                >
                  <TableIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="mt-4 h-64 w-full overflow-x-auto">
              {benchmarkChartData.length === 0 ? (
                <p className="text-sm text-rg-muted">Run benchmark to compare algorithms.</p>
              ) : benchViewMode === "chart" ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={benchmarkChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="algorithm" tick={{ fontSize: 10, fill: "#475569" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(255,255,255,0.95)",
                        border: "1px solid #BFDBFE",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="Precision"
                      fill="#60A5FA"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="Recall"
                      fill="#5EEAD4"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="F1"
                      fill="#C4B5FD"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="FalseMatch"
                      fill="#FDA4AF"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                      <th className="py-2 pr-2">Algorithm</th>
                      <th className="py-2 pr-2 text-right">Precision</th>
                      <th className="py-2 pr-2 text-right">Recall</th>
                      <th className="py-2 pr-2 text-right">F1</th>
                      <th className="py-2 text-right">False Match</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {benchmarkChartData.map((row) => (
                      <tr key={row.algorithm}>
                        <td className="py-2 pr-2 font-semibold text-rg-ink">{row.algorithm}</td>
                        <td className="py-2 pr-2 text-right font-mono">{row.Precision}%</td>
                        <td className="py-2 pr-2 text-right font-mono">{row.Recall}%</td>
                        <td className="py-2 pr-2 text-right font-mono">{row.F1}%</td>
                        <td className="py-2 text-right font-mono">{row.FalseMatch}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      )}

      {tab === "review" && (
        <section className="rg-glass rounded-2xl p-6">
          <h3 className="text-base font-bold text-rg-ink">Human Review Queue</h3>
          <p className="mt-1 text-xs text-slate-600">
            Uncertain, duplicate-competing, and inconsistent-identity links never auto-merge.
            Original observation rows are preserved unchanged.
          </p>
          {reviewItems.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              No ambiguous matches pending review in the active comparison.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {reviewItems.map((it) => (
                <div
                  key={it.id}
                  className="rounded-2xl border border-amber-200/80 bg-white/85 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-rg-ink">
                      {it.baseline_obs?.obs_code ?? "None"} ↔ {it.target_obs?.obs_code ?? "None"}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${MATCH_PILL[it.match_status] ?? "bg-slate-100 text-slate-700"}`}>
                      {it.match_status} · {Math.round(it.confidence_score * 100)}%
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{it.reason_text}</p>
                  {canReview && (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        placeholder="Reviewer rationale (required)…"
                        value={rationales[it.id] ?? ""}
                        onChange={(e) =>
                          setRationales((prev) => ({ ...prev, [it.id]: e.target.value }))
                        }
                        className="rg-input flex-1 !py-1.5 !text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReview(it.id, "CONFIRMED")}
                        className="rg-btn-primary !px-3 !py-1.5 !text-xs"
                      >
                        Confirm Match
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReview(it.id, "REJECTED")}
                        className="rg-btn-danger"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "history" && (
        <section className="rg-glass rounded-2xl p-6">
          <h3 className="text-base font-bold text-rg-ink">Comparison History</h3>
          {history.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No comparison runs saved yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
              <table className="min-w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3">Code</th>
                    <th className="px-3.5 py-3">Algorithm</th>
                    <th className="px-3.5 py-3">Matched / Ambig</th>
                    <th className="px-3.5 py-3">F1 (Synthetic)</th>
                    <th className="px-3.5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((c) => (
                    <tr key={c.id} className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold text-rg-ink">
                        {c.comparison_code}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-700">{c.algorithm}</td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">
                        {c.summary_json.matched_count ?? 0} / {c.summary_json.ambiguous_count ?? 0}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-700">
                        {Number(c.evaluation_json.f1_score ?? 0).toFixed(3)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleOpenHistory(c.id)}
                          className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
                        >
                          Open
                        </button>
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
