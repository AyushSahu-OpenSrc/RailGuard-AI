import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { AppView, DashboardSummary } from "../types";
import { GlassCard, StatusBadge } from "./ui";

interface CommandCenterChartsProps {
  summary: DashboardSummary;
  onNavigate: (view: AppView) => void;
}

export function CommandCenterCharts({ summary, onNavigate }: CommandCenterChartsProps) {
  const growth = summary.growth_series ?? [];
  const models = summary.model_comparison ?? [];
  const trends = summary.trend_breakdown ?? [];

  if (growth.length === 0 && models.length === 0) {
    return null;
  }

  return (
    <div className="grid gap-5 xl:grid-cols-12">
      {/* Run-on-Run Synthetic Growth Trajectory */}
      <GlassCard className="xl:col-span-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-rg-ink">
                Run-on-Run Synthetic Defect Propagation
              </h3>
              <StatusBadge tone="lavender">Dimensionless</StatusBadge>
            </div>
            <p className="mt-0.5 text-xs text-rg-muted">
              Mean and peak synthetic size index across successive USFD inspection cycles
              (duplicates excluded).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("trends")}
            className="text-xs font-semibold text-rg-primary hover:underline"
          >
            Inspect Trends →
          </button>
        </div>

        {growth.length > 0 ? (
          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={growth} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="rgAvgGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="rgMaxGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="run_label" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(255,255,255,0.95)",
                    borderColor: "#bfdbfe",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} verticalAlign="top" height={24} />
                <Area
                  type="monotone"
                  dataKey="max_size"
                  name="Peak Size Index"
                  stroke="#8b5cf6"
                  strokeWidth={2}
                  fill="url(#rgMaxGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="avg_size"
                  name="Mean Size Index"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#rgAvgGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-8 text-center text-xs text-rg-muted">
            Click Start Guided Demo to load synthetic inspection cycles.
          </p>
        )}

        {trends.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-[11px] font-semibold text-rg-muted">Latest Trend Mix:</span>
            {trends.map((t) => (
              <span
                key={t.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-rg-ink"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: t.color }}
                  aria-hidden="true"
                />
                {t.label}: {t.count}
              </span>
            ))}
          </div>
        )}
      </GlassCard>

      {/* ML Forecasting Benchmark (Val vs Test RMSE) */}
      <GlassCard className="xl:col-span-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-rg-ink">
                Research Forecasting Benchmark (RMSE)
              </h3>
              <StatusBadge tone="blue">Lower is Better</StatusBadge>
            </div>
            <p className="mt-0.5 text-xs text-rg-muted">
              Latest trained suite{" "}
              <span className="font-mono font-semibold text-rg-ink">
                {summary.latest_model?.model_code ?? "—"}
              </span>{" "}
              — selected strictly by validation RMSE (zero test-set peeking).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("predictions")}
            className="text-xs font-semibold text-rg-primary hover:underline"
          >
            Model Details →
          </button>
        </div>

        {models.length > 0 ? (
          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={models} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="model_name" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(255,255,255,0.95)",
                    borderColor: "#bfdbfe",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} verticalAlign="top" height={24} />
                <Bar
                  dataKey="val_rmse"
                  name="Validation RMSE"
                  fill="#60a5fa"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="test_rmse"
                  name="Test RMSE"
                  fill="#8b5cf6"
                  radius={[6, 6, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-8 text-center text-xs text-rg-muted">
            No trained model suites yet. Run Start Guided Demo to benchmark all 4 models.
          </p>
        )}

        <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-rg-muted">
          Synthetic evaluation only — not calibrated field remaining-service-life (RSL) accuracy.
          Human review required.
        </p>
      </GlassCard>
    </div>
  );
}

export default CommandCenterCharts;
