import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  ApiError,
  downloadModelExport,
  fetchDatasets,
  fetchModelVersions,
  trainForecastModels,
} from "../api";
import type { DatasetBatch, ModelVersionItem } from "../types";
import { ChartIcon, TableIcon } from "./Icons";
import { SensitivityLabPanel } from "./SensitivityLabPanel";
import { AlertBanner, EmptyState, GlassCard, KpiTile, StatusBadge, TabBar } from "./ui";

type PredTab = "compare" | "forecasts" | "explain" | "card" | "robustness";

interface PredictionsViewProps {
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
}

export function PredictionsView({
  initialBatchId = null,
  onBatchChange,
}: PredictionsViewProps = {}) {
  const [tab, setTab] = useState<PredTab>("compare");
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [seed, setSeed] = useState(42);
  const [horizon, setHorizon] = useState(1);
  const [repeats, setRepeats] = useState(5);
  const [models, setModels] = useState<ModelVersionItem[]>([]);
  const [active, setActive] = useState<ModelVersionItem | null>(null);
  const [chartMode, setChartMode] = useState<"chart" | "table">("chart");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchDatasets(), fetchModelVersions()])
      .then(([dsList, mvList]) => {
        setBatches(dsList);
        setModels(mvList);
        const chosen =
          initialBatchId && dsList.some((b) => b.id === initialBatchId)
            ? initialBatchId
            : (dsList[0]?.id ?? "");
        setBatchId(chosen);
        const matchingModel = mvList.find((m) => m.training_batch_id === chosen) ?? null;
        setActive(matchingModel);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load ML workspace.");
      });
  }, [initialBatchId]);

  async function handleTrain() {
    if (!batchId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await trainForecastModels({
        dataset_batch_id: batchId,
        random_seed: seed,
        horizon_runs: horizon,
        repeated_splits: repeats,
      });
      setActive(res);
      setModels((prev) => [res, ...prev]);
      setNotice(
        res.metrics_json.status === "COMPLETED"
          ? `Trained ${res.model_code} — Best validation model: ${res.algorithm_name} (unvalidated synthetic demo).`
          : `Recorded ${res.model_code} as INSUFFICIENT_DATA (${res.metrics_json.total_step_pairs} step pairs; 12 required).`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Model training failed.");
    } finally {
      setBusy(false);
    }
  }

  const batchModels = useMemo(
    () => (batchId ? models.filter((m) => m.training_batch_id === batchId) : models),
    [models, batchId],
  );
  const evalRows = useMemo(() => active?.metrics_json.models ?? [], [active]);
  const bestModelRow = useMemo(() => {
    if (!active) return null;
    return evalRows.find((r) => r.model_name === active.algorithm_name) ?? evalRows[0] ?? null;
  }, [active, evalRows]);

  const explainData = useMemo(() => {
    if (!bestModelRow) return [];
    return Object.entries(bestModelRow.explainability).map(([feature, value]) => ({
      feature: feature.replace(/_/g, " "),
      importance: Math.abs(Number(value)),
      signed: Number(value),
    }));
  }, [bestModelRow]);

  return (
    <div className="space-y-5">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="lavender">SYNTHETIC ML RESEARCH ONLY · NOT FIELD VALIDATED</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Reproducible Forecasting &amp; Model Comparison
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Asset-grouped 60/20/20 train/validation/test splits comparing Naive Persistence,
              Linear Regression, Random Forest, and Gradient Boosting with 90% conformal residual
              intervals.
            </p>
          </div>
          {active && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void downloadModelExport(active.id, active.model_code, "csv")}
                className="rg-btn-secondary !py-2 !text-xs"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => void downloadModelExport(active.id, active.model_code, "json")}
                className="rg-btn-secondary !py-2 !text-xs"
              >
                Export JSON
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-semibold text-rg-muted">Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchId(nextId);
                // Prevent stale model results from a different batch from appearing
                const matching = models.find((m) => m.training_batch_id === nextId) ?? null;
                setActive(matching);
                onBatchChange?.(nextId);
              }}
              className="rg-input mt-1"
            >
              {batches.length === 0 && <option value="">No batches available</option>}
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Random Seed</span>
            <input
              type="number"
              min={1}
              max={999999}
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 42)}
              className="rg-input mt-1 tabular-nums"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Horizon (Cycles)</span>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="rg-input mt-1"
            >
              <option value={1}>+1 Cycle</option>
              <option value={2}>+2 Cycles</option>
              <option value={3}>+3 Cycles</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Repeated Splits</span>
            <select
              value={repeats}
              onChange={(e) => setRepeats(Number(e.target.value))}
              className="rg-input mt-1"
            >
              <option value={1}>1 split (single)</option>
              <option value={3}>3 seeded splits</option>
              <option value={5}>5 seeded splits</option>
              <option value={10}>10 seeded splits</option>
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {batchModels.length > 0 ? (
            <select
              aria-label="Select saved model run"
              value={active?.id ?? ""}
              onChange={(e) => setActive(batchModels.find((m) => m.id === e.target.value) ?? null)}
              className="rg-input !w-64 !py-1.5 !text-xs"
            >
              {batchModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.model_code} · {m.algorithm_name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-rg-muted">No models trained for this batch yet</span>
          )}
          <button
            type="button"
            disabled={busy || !batchId}
            onClick={() => void handleTrain()}
            className="rg-btn-primary"
          >
            {busy ? "Training Suite…" : "Train & Evaluate Models"}
          </button>
        </div>

        {error && (
          <AlertBanner tone="error" className="mt-3">
            {error}
          </AlertBanner>
        )}
        {notice && (
          <AlertBanner tone="success" className="mt-3">
            {notice}
          </AlertBanner>
        )}
      </GlassCard>

      {active && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile
              label="Evaluation Protocol"
              value={`${active.metrics_json.repeated_splits ?? 1}× Asset-Grouped`}
              tone={active.metrics_json.status === "COMPLETED" ? "mint" : "amber"}
              caption={`${active.metrics_json.unique_tracks} tracks · ${active.metrics_json.total_step_pairs} pairs (${active.metrics_json.train_pairs}/${active.metrics_json.val_pairs}/${active.metrics_json.test_pairs})`}
            />
            <KpiTile
              label="Validation-Selected"
              value={active.algorithm_name.replace(/_/g, " ")}
              tone="blue"
              caption={
                active.metrics_json.val_vs_test_winner_match === false
                  ? `Test leader: ${active.metrics_json.test_leader_name ?? "—"} (no test peeking)`
                  : "Matches independent test leader"
              }
            />
            <KpiTile
              label="Mean Test RMSE (± std)"
              value={
                bestModelRow
                  ? `${bestModelRow.test_rmse.toFixed(2)}${bestModelRow.test_rmse_std ? ` ± ${bestModelRow.test_rmse_std.toFixed(2)}` : ""}`
                  : "—"
              }
              tone="lavender"
              caption={
                bestModelRow
                  ? `Mean MAE ${bestModelRow.test_mae.toFixed(2)} · vs Baseline ${bestModelRow.vs_baseline_rmse_pct.toFixed(1)}%`
                  : "—"
              }
            />
            <KpiTile
              label="90% Interval Coverage"
              value={bestModelRow ? `${bestModelRow.coverage_90_pct}%` : "—"}
              caption={
                bestModelRow
                  ? `±${bestModelRow.interval_half_width_90.toFixed(2)} idx half-width`
                  : "—"
              }
            />
          </div>

          <AlertBanner tone="info">
            {active.metrics_json.xgboost_note} · Selection strictly uses validation RMSE mean (
            {active.metrics_json.selection_protocol ?? "validation_only"}); independent test splits are
            preserved solely for final reporting.
          </AlertBanner>

          <TabBar<PredTab>
            ariaLabel="Prediction sections"
            activeId={tab}
            onChange={setTab}
            tabs={[
              { id: "compare", label: "Model Comparison" },
              { id: "forecasts", label: `Track Forecasts (${active.metrics_json.forecasts_preview.length})` },
              { id: "explain", label: "Feature Explainability" },
              { id: "card", label: "Model Card" },
              { id: "robustness", label: "Robustness Lab" },
            ]}
          />

          {tab === "compare" && (
            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-rg-ink">
                  Validation vs Independent Test RMSE (Dimensionless Index)
                </h3>
                <div className="inline-flex rounded-xl border border-slate-200 bg-white/85 p-0.5">
                  <button
                    type="button"
                    aria-label="Chart view"
                    onClick={() => setChartMode("chart")}
                    className={`rounded-lg p-1.5 ${chartMode === "chart" ? "bg-rg-blue/70 text-blue-900" : "text-rg-muted"}`}
                  >
                    <ChartIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Table view"
                    onClick={() => setChartMode("table")}
                    className={`rounded-lg p-1.5 ${chartMode === "table" ? "bg-rg-blue/70 text-blue-900" : "text-rg-muted"}`}
                  >
                    <TableIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {evalRows.length === 0 ? (
                <p className="mt-4 text-xs text-rg-muted">
                  Insufficient synthetic step pairs to train models. Generate a batch with more
                  specimens/runs (minimum 12 step pairs).
                </p>
              ) : chartMode === "chart" ? (
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={evalRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="model_name" tick={{ fontSize: 10, fill: "#475569" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                      <Tooltip />
                      <Legend verticalAlign="top" height={28} />
                      <Bar dataKey="val_rmse" name="Validation RMSE (μ ± σ)" fill="#93C5FD" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                        <ErrorBar dataKey="val_rmse_std" width={4} strokeWidth={1.5} stroke="#1E40AF" />
                      </Bar>
                      <Bar dataKey="test_rmse" name="Test RMSE (μ ± σ)" fill="#C4B5FD" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                        <ErrorBar dataKey="test_rmse_std" width={4} strokeWidth={1.5} stroke="#5B21B6" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                        <th className="py-2 pr-2">Model</th>
                        <th className="py-2 pr-2 text-right">Val RMSE (μ±σ)</th>
                        <th className="py-2 pr-2 text-right">Test MAE (μ±σ)</th>
                        <th className="py-2 pr-2 text-right">Test RMSE (μ±σ)</th>
                        <th className="py-2 pr-2 text-right">Test R²</th>
                        <th className="py-2 pr-2 text-right">90% Cov.</th>
                        <th className="py-2 text-right">vs Baseline</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {evalRows.map((r) => (
                        <tr key={r.model_name}>
                          <td className="py-2.5 pr-2 font-semibold text-rg-ink">{r.model_name}</td>
                          <td className="py-2.5 pr-2 text-right font-mono">
                            {r.val_rmse.toFixed(3)}
                            {r.val_rmse_std ? ` ± ${r.val_rmse_std.toFixed(2)}` : ""}
                          </td>
                          <td className="py-2.5 pr-2 text-right font-mono">
                            {r.test_mae.toFixed(3)}
                            {r.test_mae_std ? ` ± ${r.test_mae_std.toFixed(2)}` : ""}
                          </td>
                          <td className="py-2.5 pr-2 text-right font-mono">
                            {r.test_rmse.toFixed(3)}
                            {r.test_rmse_std ? ` ± ${r.test_rmse_std.toFixed(2)}` : ""}
                          </td>
                          <td className="py-2.5 pr-2 text-right font-mono">{r.test_r2.toFixed(3)}</td>
                          <td className="py-2.5 pr-2 text-right font-mono">{r.coverage_90_pct}%</td>
                          <td className="py-2.5 text-right font-mono">{r.vs_baseline_rmse_pct.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(active.metrics_json.split_summaries?.length ?? 0) > 1 && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h4 className="text-xs font-bold text-rg-ink">
                    Per-Split Reproducibility Log ({active.metrics_json.split_summaries?.length} Asset-Grouped Repeats)
                  </h4>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 uppercase text-rg-muted">
                          <th className="py-1.5 pr-2">Repeat</th>
                          <th className="py-1.5 pr-2">Seed</th>
                          <th className="py-1.5 pr-2">Pairs (Tr/Va/Te)</th>
                          <th className="py-1.5 pr-2">Val Selected</th>
                          <th className="py-1.5">Test Leader</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {active.metrics_json.split_summaries?.map((s) => (
                          <tr key={s.repeat_index}>
                            <td className="py-1.5 pr-2">#{s.repeat_index}</td>
                            <td className="py-1.5 pr-2">{s.split_seed}</td>
                            <td className="py-1.5 pr-2">
                              {s.train_pairs}/{s.val_pairs}/{s.test_pairs}
                            </td>
                            <td className="py-1.5 pr-2 text-rg-primary">{s.val_winner}</td>
                            <td className="py-1.5">{s.test_leader}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </GlassCard>
          )}

          {tab === "forecasts" && (
            <GlassCard>
              <h3 className="text-sm font-bold text-rg-ink">
                Illustrative +{active.metrics_json.horizon_runs}-Cycle Projections (NOT Certified RSL)
              </h3>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                      <th className="py-2 pr-2">Track</th>
                      <th className="py-2 pr-2 text-right">Last Size</th>
                      <th className="py-2 pr-2 text-right">ML Forecast</th>
                      <th className="py-2 pr-2 text-right">90% Interval</th>
                      <th className="py-2 pr-2 text-right">Holt TS</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {active.metrics_json.forecasts_preview.map((f) => (
                      <tr key={f.track_key}>
                        <td className="py-2.5 pr-2">
                          <p className="font-semibold text-rg-ink">{f.track_key}</p>
                          <p className="text-[11px] text-rg-muted">{f.specimen_code ?? "Unlinked"}</p>
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono">{f.last_size_index.toFixed(2)}</td>
                        <td className="py-2.5 pr-2 text-right font-mono font-bold text-rg-primary">
                          {f.predicted_size_index.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono text-rg-muted">
                          [{f.interval_lower_90.toFixed(1)}, {f.interval_upper_90.toFixed(1)}]
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono">
                          {f.holt_smoothing_forecast !== null ? f.holt_smoothing_forecast.toFixed(2) : "—"}
                        </td>
                        <td className="py-2.5">
                          <StatusBadge tone={f.insufficient_history ? "amber" : "mint"}>
                            {f.insufficient_history ? "Low history (<3)" : "Synthetic proj."}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          )}

          {tab === "explain" && (
            <GlassCard>
              <h3 className="text-sm font-bold text-rg-ink">
                Feature Explainability — {bestModelRow?.model_name ?? "—"}
              </h3>
              <p className="mt-1 text-xs text-rg-muted">
                Normalized feature importance / coefficient magnitudes on synthetic training inputs.
              </p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={explainData} layout="vertical" margin={{ left: 30, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis type="category" dataKey="feature" width={130} tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip />
                    <Bar dataKey="importance" name="Relative Magnitude" fill="#5EEAD4" radius={[0, 6, 6, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {tab === "card" && (
            <GlassCard>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-rg-ink">
                  Research Model Card — {active.model_code}
                </h3>
                <StatusBadge tone="lavender">UNVALIDATED SYNTHETIC PROTOTYPE</StatusBadge>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-xl border border-rg-blue/60 bg-white/85 p-3.5">
                  <p className="font-bold text-rg-ink">Intended Use</p>
                  <p className="mt-1 text-rg-muted leading-relaxed">
                    Software pipeline verification, reproducible run-on-run research benchmarking,
                    and human-reviewed exploratory decision support using synthetic dimensionless
                    USFD fixtures.
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                  <p className="font-bold text-rose-900">Out-of-Scope / Prohibited Use</p>
                  <p className="mt-1 text-rose-800 leading-relaxed">
                    Operational railway safety decisions, autonomous track control, statutory
                    condemnation thresholds, or claiming certified remaining service life (RSL).
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white/85 p-3.5">
                  <p className="font-bold text-rg-ink">Evaluation &amp; Leakage Prevention</p>
                  <p className="mt-1 text-rg-muted leading-relaxed">
                    {active.metrics_json.repeated_splits ?? 1}× repeated deterministic asset-grouped
                    60/20/20 splits (seed {active.metrics_json.random_seed}). Model selection uses
                    validation RMSE mean exclusively; independent test sets are never peeked at.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white/85 p-3.5">
                  <p className="font-bold text-rg-ink">Key Substitutions &amp; Limitations</p>
                  <p className="mt-1 text-rg-muted leading-relaxed">
                    {active.metrics_json.xgboost_note} Small synthetic samples exhibit split
                    variance; 90% intervals are empirical residual quantiles, not calibrated field
                    guarantees.
                  </p>
                </div>
              </div>
            </GlassCard>
          )}
          {tab === "robustness" && (
            <SensitivityLabPanel batchId={batchId} randomSeed={seed} />
          )}
        </>
      )}

      {!active && (
        <EmptyState
          title="No model evaluations yet"
          description="Select a synthetic dataset batch above and click Train & Evaluate Models to run asset-grouped Naive, Linear Regression, Random Forest, and Gradient Boosting benchmarks."
        />
      )}
    </div>
  );
}
export default PredictionsView;
