import { useState } from "react";

import { ApiError, runSensitivityExperiments, type SensitivityReport } from "../api";
import { AlertBanner, GlassCard, StatusBadge } from "./ui";

interface SensitivityLabPanelProps {
  batchId: string;
  randomSeed: number;
}

export function SensitivityLabPanel({ batchId, randomSeed }: SensitivityLabPanelProps) {
  const [report, setReport] = useState<SensitivityReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRun() {
    if (!batchId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runSensitivityExperiments({
        dataset_batch_id: batchId,
        random_seed: randomSeed,
        repeated_splits: 3,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sensitivity sweep failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleExportJson() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.batch_code}_sensitivity_report.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <GlassCard className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <StatusBadge tone="lavender">REAL COMPUTED ROBUSTNESS EXPERIMENTS · NO HARDCODED METRICS</StatusBadge>
          <h3 className="mt-2 text-sm font-bold text-rg-ink">
            ML Sensitivity &amp; Chronological Temporal Holdout Lab
          </h3>
          <p className="mt-0.5 text-xs text-rg-muted">
            Executes live sweeps for missing data (0–30%), noise, outliers, duplicates, and a
            chronological temporal holdout with training/inference timing.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {report && (
            <button type="button" onClick={handleExportJson} className="rg-btn-secondary !px-3 !py-1.5 !text-xs">
              Export JSON
            </button>
          )}
          <button
            type="button"
            disabled={busy || !batchId}
            onClick={() => void handleRun()}
            className="rg-btn-primary !px-4 !py-1.5 !text-xs"
          >
            {busy ? "Running Sweeps…" : "Run Sensitivity Lab"}
          </button>
        </div>
      </div>

      {error && <AlertBanner tone="error">{error}</AlertBanner>}

      {report && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white/85 p-3 text-xs">
              <p className="text-[10px] font-bold uppercase text-rg-muted">Batch / Seed</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">{report.batch_code} · {report.random_seed}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white/85 p-3 text-xs">
              <p className="text-[10px] font-bold uppercase text-rg-muted">Independent Assets</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">{report.independent_assets}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white/85 p-3 text-xs">
              <p className="text-[10px] font-bold uppercase text-rg-muted">Irregular Interval Rate</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">{report.irregular_interval_rate_pct}%</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white/85 p-3 text-xs">
              <p className="text-[10px] font-bold uppercase text-rg-muted">Temporal Holdout</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">
                {report.temporal_holdout.train_pairs} / {report.temporal_holdout.test_pairs} pairs
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-3">
              <p className="mb-2 text-xs font-bold text-rg-ink">Missing Observation Sweep (0% → 30%)</p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase text-rg-muted">
                    <th className="py-1 pr-2">Level</th>
                    <th className="py-1 pr-2 text-right">Pairs</th>
                    <th className="py-1 pr-2">Best Model</th>
                    <th className="py-1 pr-2 text-right">RMSE</th>
                    <th className="py-1 text-right">90% Cov</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.missing_sweep.map((r) => (
                    <tr key={r.level_label}>
                      <td className="py-1 pr-2 font-mono font-semibold">{r.level_label}</td>
                      <td className="py-1 pr-2 text-right font-mono">{r.usable_pairs}</td>
                      <td className="py-1 pr-2 text-[11px] text-rg-muted">{r.best_model ?? "—"}</td>
                      <td className="py-1 pr-2 text-right font-mono">{r.best_test_rmse?.toFixed(2) ?? "—"}</td>
                      <td className="py-1 text-right font-mono">{r.coverage_90_pct?.toFixed(1) ?? "—"}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-3">
              <p className="mb-2 text-xs font-bold text-rg-ink">Chronological Temporal Holdout</p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase text-rg-muted">
                    <th className="py-1 pr-2">Model</th>
                    <th className="py-1 pr-2 text-right">RMSE</th>
                    <th className="py-1 pr-2 text-right">MAE</th>
                    <th className="py-1 pr-2 text-right">R²</th>
                    <th className="py-1 text-right">Fit (ms)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.temporal_holdout.models.map((m) => (
                    <tr key={m.model_name}>
                      <td className="py-1 pr-2 font-semibold text-rg-ink">{m.model_name}</td>
                      <td className="py-1 pr-2 text-right font-mono">{m.rmse.toFixed(2)}</td>
                      <td className="py-1 pr-2 text-right font-mono">{m.mae.toFixed(2)}</td>
                      <td className="py-1 pr-2 text-right font-mono">{m.r2.toFixed(3)}</td>
                      <td className="py-1 text-right font-mono">{m.training_ms.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-3">
              <p className="mb-2 text-xs font-bold text-rg-ink">Measurement Noise Sweep</p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase text-rg-muted">
                    <th className="py-1 pr-2">Noise</th>
                    <th className="py-1 pr-2 text-right">RMSE</th>
                    <th className="py-1 pr-2 text-right">Base RMSE</th>
                    <th className="py-1 text-right">Width ±</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.noise_sweep.map((r) => (
                    <tr key={r.level_label}>
                      <td className="py-1 pr-2 font-mono font-semibold">{r.level_label}</td>
                      <td className="py-1 pr-2 text-right font-mono">{r.best_test_rmse?.toFixed(2) ?? "—"}</td>
                      <td className="py-1 pr-2 text-right font-mono">{r.baseline_test_rmse?.toFixed(2) ?? "—"}</td>
                      <td className="py-1 text-right font-mono">{r.interval_half_width_90?.toFixed(2) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-3">
              <p className="mb-2 text-xs font-bold text-rg-ink">Outlier &amp; Duplicate Safeguards</p>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase text-rg-muted">
                    <th className="py-1 pr-2">Condition</th>
                    <th className="py-1 pr-2 text-right">Pairs</th>
                    <th className="py-1 text-right">RMSE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...report.outlier_sweep, ...report.duplicate_sweep.slice(1)].map((r) => (
                    <tr key={`${r.condition}-${r.level_label}`}>
                      <td className="py-1 pr-2 font-semibold text-rg-ink">
                        {r.condition === "outlier_rate" ? `Outliers ${r.level_label}` : `Duplicates ${r.level_label}`}
                      </td>
                      <td className="py-1 pr-2 text-right font-mono">{r.usable_pairs}</td>
                      <td className="py-1 text-right font-mono">{r.best_test_rmse?.toFixed(2) ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
