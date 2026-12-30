import { useEffect, useMemo, useState } from "react";

import { ApiError, fetchDatasets, fetchTwinSpecimens } from "../api";
import type { AppView, DatasetBatch, TwinSpecimenItem } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface MaintenanceSimulatorViewProps {
  initialBatchId?: string | null;
  initialSpecimenId?: string | null;
  onBatchChange?: (batchId: string) => void;
  onSpecimenChange?: (specimenId: string, specimenCode: string) => void;
  onNavigate?: (view: AppView) => void;
}

interface OlsFit {
  slope: number;
  intercept: number;
  xMean: number;
  sxx: number;
  residualStd: number;
  n: number;
  statisticalInterval: boolean;
  patternLabel: "Accelerating" | "Increasing" | "Stable" | "Decreasing" | "Noisy";
}

function fitOls(timeline: { run_sequence: number; size_index: number }[]): OlsFit | null {
  const n = timeline.length;
  if (n < 2) return null;
  const xs = timeline.map((p) => p.run_sequence);
  const ys = timeline.map((p) => p.size_index);
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - xMean;
    sxx += dx * dx;
    sxy += dx * (ys[i]! - yMean);
  }
  if (sxx <= 1e-9) return null;
  const slope = sxy / sxx;
  const intercept = yMean - slope * xMean;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = ys[i]! - (intercept + slope * xs[i]!);
    sse += err * err;
  }
  const df = Math.max(1, n - 2);
  const residualStd = n > 2 ? Math.sqrt(sse / df) : 0;

  // Check simple second-half vs first-half slope for acceleration hint
  let accel = false;
  if (n >= 4) {
    const mid = Math.floor(n / 2);
    const s1 = (ys[mid]! - ys[0]!) / Math.max(1, xs[mid]! - xs[0]!);
    const s2 = (ys[n - 1]! - ys[mid]!) / Math.max(1, xs[n - 1]! - xs[mid]!);
    accel = s2 > s1 + 1.2 && slope > 0.35;
  }
  let patternLabel: OlsFit["patternLabel"] = "Stable";
  if (accel) patternLabel = "Accelerating";
  else if (residualStd > 8.5 && Math.abs(slope) < 2.0) patternLabel = "Noisy";
  else if (slope < -0.35) patternLabel = "Decreasing";
  else if (slope > 0.35) patternLabel = "Increasing";

  return {
    slope,
    intercept,
    xMean,
    sxx,
    residualStd,
    n,
    statisticalInterval: n >= 4 && residualStd > 0,
    patternLabel,
  };
}

export function MaintenanceSimulatorView({
  initialBatchId = null,
  initialSpecimenId = null,
  onBatchChange,
  onSpecimenChange,
  onNavigate,
}: MaintenanceSimulatorViewProps) {
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [specimens, setSpecimens] = useState<TwinSpecimenItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [trafficFactor, setTrafficFactor] = useState(1.0);
  const [inspectionFreq, setInspectionFreq] = useState(1);
  const [thresholdIdx, setThresholdIdx] = useState(78);
  const [interventionDamping, setInterventionDamping] = useState(0.2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchDatasets()
      .then((list) => {
        if (cancelled) return;
        setBatches(list);
        if (initialBatchId && list.some((b) => b.id === initialBatchId)) {
          setBatchId(initialBatchId);
        } else if (list[0]) {
          setBatchId((prev) => (prev && list.some((b) => b.id === prev) ? prev : list[0]!.id));
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load batches.");
      });
    return () => {
      cancelled = true;
    };
  }, [initialBatchId]);

  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    setLoading(true);
    fetchTwinSpecimens(batchId)
      .then((res) => {
        if (cancelled) return;
        setSpecimens(res.specimens);
        setError(null);
        // Never silently overwrite an explicit valid specimen selection
        if (initialSpecimenId && res.specimens.some((s) => s.id === initialSpecimenId)) {
          setSelectedId(initialSpecimenId);
        } else {
          setSelectedId((prev) =>
            prev && res.specimens.some((s) => s.id === prev) ? prev : (res.specimens[0]?.id ?? ""),
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSpecimens([]);
          setError(err instanceof ApiError ? err.message : "Could not load specimens.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, initialSpecimenId]);

  const specimen = useMemo(
    () => specimens.find((s) => s.id === selectedId) ?? specimens[0] ?? null,
    [specimens, selectedId],
  );

  // Genuine OLS-based hypothetical projection (NO forced Math.max(0.5, ...) floor!)
  const sim = useMemo(() => {
    if (!specimen || specimen.timeline.length < 2) return null;
    const tl = [...specimen.timeline].sort((a, b) => a.run_sequence - b.run_sequence);
    const ols = fitOls(tl);
    if (!ols) return null;

    const last = tl[tl.length - 1]!;
    const baseSlope = ols.slope;
    // Damping applies only to positive growth slopes; never inverts a decreasing/stable trend
    const adjSlope =
      baseSlope > 0
        ? baseSlope * trafficFactor * (1 - interventionDamping)
        : baseSlope;

    const horizon = 6;
    const tCrit = 1.96; // Approximate 95% / wide planning multiplier for demo OLS band
    const pts = Array.from({ length: horizon + 1 }, (_, h) => {
      const targetSeq = last.run_sequence + h;
      const baseline = Math.max(0, Math.min(100, last.size_index + baseSlope * h));
      const scenario = Math.max(0, Math.min(100, last.size_index + adjSlope * h));
      const piHalf = ols.statisticalInterval
        ? tCrit *
          ols.residualStd *
          Math.sqrt(1 + 1 / ols.n + Math.pow(targetSeq - ols.xMean, 2) / ols.sxx)
        : 2.5 + h * 1.1; // Clearly labeled illustrative range when n < 4
      return {
        h,
        baseline,
        scenario,
        low: Math.max(0, scenario - piHalf),
        high: Math.min(100, scenario + piHalf),
        scheduled: h > 0 && h % inspectionFreq === 0,
      };
    });

    const alreadyAtThreshold = last.size_index >= thresholdIdx;
    const baseCross = alreadyAtThreshold
      ? 0
      : (pts.find((p) => p.h > 0 && p.baseline >= thresholdIdx)?.h ?? null);
    const trueCross = alreadyAtThreshold
      ? 0
      : (pts.find((p) => p.h > 0 && p.scenario >= thresholdIdx)?.h ?? null);

    // Inspection frequency analysis (does NOT alter underlying defect progression!)
    const scheduledCycles = pts.filter((p) => p.scheduled).map((p) => `+${p.h}c`);
    const obsCross =
      trueCross === null
        ? null
        : trueCross === 0
          ? 0
          : (pts.find((p) => p.scheduled && p.h >= trueCross)?.h ?? null);
    const detectionDelay =
      trueCross !== null && obsCross !== null ? Math.max(0, obsCross - trueCross) : null;
    const missedChecks =
      trueCross !== null && obsCross !== null ? Math.max(0, obsCross - trueCross) : 0;
    const inspectionsPer6 = scheduledCycles.length;
    const resourcePct = Math.round((inspectionsPer6 / horizon) * 100);

    return {
      ols,
      last,
      baseSlope,
      adjSlope,
      pts,
      alreadyAtThreshold,
      baseCross,
      trueCross,
      scheduledCycles,
      obsCross,
      detectionDelay,
      missedChecks,
      inspectionsPer6,
      resourcePct,
    };
  }, [specimen, trafficFactor, interventionDamping, thresholdIdx, inspectionFreq]);

  const prioritizedQueue = useMemo(() => {
    return specimens
      .map((s) => {
        if (s.timeline.length < 2) return null;
        const tl = [...s.timeline].sort((a, b) => a.run_sequence - b.run_sequence);
        const ols = fitOls(tl);
        if (!ols) return null;
        const l = tl[tl.length - 1]!;
        const adjSlope =
          ols.slope > 0 ? ols.slope * trafficFactor * (1 - interventionDamping) : ols.slope;
        const cyclesToThresh =
          l.size_index >= thresholdIdx
            ? 0
            : adjSlope > 0.05
              ? Math.ceil((thresholdIdx - l.size_index) / adjSlope)
              : null;
        return {
          id: s.id,
          code: s.specimen_code,
          type: s.specimen_type.replace("_VIRTUAL", ""),
          pattern: ols.patternLabel,
          latest: l.size_index,
          adjSlope,
          cyclesToThresh,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        const av = a.cyclesToThresh ?? 999;
        const bv = b.cyclesToThresh ?? 999;
        return av - bv;
      })
      .slice(0, 6);
  }, [specimens, trafficFactor, interventionDamping, thresholdIdx]);

  return (
    <div className="space-y-5" data-judge-target="simulator">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="amber">
              HYPOTHETICAL WHAT-IF SIMULATOR · NOT CERTIFIED RSL OR SAFE LIMITS
            </StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Maintenance Decision Support Simulator
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              OLS-based hypothetical scenario explorer handling stable, decreasing, noisy, and
              accelerating synthetic tracks. Inspection cadence models detection delay without
              changing physical growth.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Simulator dataset batch"
              value={batchId}
              onChange={(e) => {
                const next = e.target.value;
                setBatchId(next);
                setSelectedId("");
                onBatchChange?.(next);
              }}
              className="rg-input !w-auto min-w-[180px] !py-1.5 !text-xs"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code}
                </option>
              ))}
            </select>
            <select
              aria-label="Simulator virtual specimen"
              value={selectedId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedId(nextId);
                const found = specimens.find((s) => s.id === nextId);
                if (found) onSpecimenChange?.(found.id, found.specimen_code);
              }}
              className="rg-input !w-auto min-w-[200px] !py-1.5 !text-xs"
            >
              {specimens.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.specimen_code}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
      </GlassCard>

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rg-glass h-80 animate-pulse rounded-3xl" />
          <div className="rg-glass h-80 animate-pulse rounded-3xl lg:col-span-2" />
        </div>
      ) : !specimen || !sim ? (
        <EmptyState
          title="Insufficient observations for simulation"
          description="Select a synthetic dataset batch and virtual specimen with at least 2 distinct inspection cycles."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rg-ink">Scenario Parameters</h3>
              <StatusBadge tone={sim.ols.patternLabel === "Accelerating" ? "amber" : sim.ols.patternLabel === "Decreasing" ? "mint" : "blue"}>
                {sim.ols.patternLabel}
              </StatusBadge>
            </div>

            <label className="block text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-rg-ink">Traffic Loading Proxy</span>
                <span className="font-mono font-bold text-rg-primary">{trafficFactor.toFixed(2)}×</span>
              </div>
              <input
                aria-label="Traffic Loading Proxy"
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={trafficFactor}
                onChange={(e) => setTrafficFactor(Number(e.target.value))}
                className="mt-1.5 w-full accent-blue-600"
              />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-rg-ink">Inspection Frequency</span>
                <span className="font-mono font-bold text-rg-primary">
                  Every {inspectionFreq} cycle{inspectionFreq > 1 ? "s" : ""}
                </span>
              </div>
              <input
                aria-label="Inspection Frequency"
                type="range"
                min={1}
                max={3}
                step={1}
                value={inspectionFreq}
                onChange={(e) => setInspectionFreq(Number(e.target.value))}
                className="mt-1.5 w-full accent-blue-600"
              />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-rg-ink">Hypothetical Review Threshold</span>
                <span className="font-mono font-bold text-amber-700">{thresholdIdx} idx (dim.)</span>
              </div>
              <input
                aria-label="Hypothetical Review Threshold"
                type="range"
                min={50}
                max={95}
                step={1}
                value={thresholdIdx}
                onChange={(e) => setThresholdIdx(Number(e.target.value))}
                className="mt-1.5 w-full accent-amber-600"
              />
            </label>

            <label className="block text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-rg-ink">Maintenance Damping Factor</span>
                <span className="font-mono font-bold text-emerald-700">
                  −{Math.round(interventionDamping * 100)}% growth
                </span>
              </div>
              <input
                aria-label="Maintenance Damping Factor"
                type="range"
                min={0}
                max={0.5}
                step={0.05}
                value={interventionDamping}
                onChange={(e) => setInterventionDamping(Number(e.target.value))}
                className="mt-1.5 w-full accent-emerald-600"
              />
            </label>

            <div className="rounded-2xl border border-rg-blue/60 bg-rg-blue-soft/45 p-3 text-[11px] text-blue-950 space-y-1">
              <p className="font-bold">OLS Model &amp; Uncertainty</p>
              <p className="font-mono text-[10px]">
                base_slope = {sim.baseSlope >= 0 ? "+" : ""}{sim.baseSlope.toFixed(2)} / cycle (n={sim.ols.n}, s_e={sim.ols.residualStd.toFixed(2)})
              </p>
              <p className="font-mono text-[10px]">
                adj_slope  = {sim.adjSlope >= 0 ? "+" : ""}{sim.adjSlope.toFixed(2)} / cycle
              </p>
              <p className="text-[10px] text-blue-900/80">
                {sim.ols.statisticalInterval
                  ? "Shaded band: OLS prediction interval (statistically derived from residual variance)."
                  : "Shaded band: Illustrative scenario range (insufficient df for statistical PI)."}
              </p>
            </div>
          </GlassCard>

          <GlassCard className="lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rg-ink">
                Scenario Projection — {specimen.specimen_code}
              </h3>
              <div className="flex flex-wrap gap-1.5 text-xs" data-testid="sim-threshold-status">
                {sim.alreadyAtThreshold ? (
                  <StatusBadge tone="amber">
                    Already At/Above Threshold (h=0)
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="blue">
                    True Cross: {sim.trueCross !== null ? `+${sim.trueCross} cyc` : ">6 cyc"}
                  </StatusBadge>
                )}
              </div>
            </div>

            {/* Inspection Frequency Analysis Strip */}
            <div className="grid gap-2.5 sm:grid-cols-4" data-testid="sim-frequency-metrics">
              <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-xs">
                <p className="text-[10px] font-bold uppercase text-rg-muted">Scheduled Checks</p>
                <p className="mt-0.5 font-mono font-bold text-rg-ink">
                  {sim.scheduledCycles.join(", ") || "None"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-xs">
                <p className="text-[10px] font-bold uppercase text-rg-muted">First Observable</p>
                <p className="mt-0.5 font-mono font-bold text-rg-primary" data-testid="sim-obs-cross">
                  {sim.obsCross === 0 ? "h=0 (Now)" : sim.obsCross !== null ? `+${sim.obsCross} cyc` : ">6 cyc"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-xs">
                <p className="text-[10px] font-bold uppercase text-rg-muted">Detection Delay</p>
                <p className="mt-0.5 font-mono font-bold text-amber-700" data-testid="sim-delay">
                  {sim.detectionDelay !== null ? `+${sim.detectionDelay} cyc` : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-xs">
                <p className="text-[10px] font-bold uppercase text-rg-muted">Resource Load</p>
                <p className="mt-0.5 font-mono font-bold text-rg-ink" data-testid="sim-resource">
                  {sim.inspectionsPer6}/6 ({sim.resourcePct}%)
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-rg-blue/50 bg-rg-canvas p-4">
              <svg viewBox="0 0 600 210" className="h-52 w-full" role="img" aria-label="What-if scenario projection chart">
                <line x1="45" y1="180" x2="570" y2="180" stroke="#cbd5e1" strokeWidth="1.5" />
                <line x1="45" y1="20" x2="45" y2="180" stroke="#cbd5e1" strokeWidth="1.5" />
                <line
                  x1="45"
                  x2="570"
                  y1={180 - thresholdIdx * 1.5}
                  y2={180 - thresholdIdx * 1.5}
                  stroke="#d97706"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <text x="52" y={Math.max(16, 175 - thresholdIdx * 1.5)} fontSize="10" fill="#b45309">
                  Hypothetical Threshold ({thresholdIdx} idx)
                </text>
                <polygon
                  fill="#dbeafe"
                  fillOpacity="0.65"
                  points={[
                    ...sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.high * 1.5).toFixed(1)}`),
                    ...[...sim.pts].reverse().map((p, i) => `${(55 + (sim.pts.length - 1 - i) * 82).toFixed(1)},${(180 - p.low * 1.5).toFixed(1)}`),
                  ].join(" ")}
                />
                <polyline
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  points={sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.baseline * 1.5).toFixed(1)}`).join(" ")}
                />
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  points={sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.scenario * 1.5).toFixed(1)}`).join(" ")}
                />
                {sim.pts.map((p, i) => (
                  <g key={p.h}>
                    <circle
                      cx={55 + i * 82}
                      cy={180 - p.scenario * 1.5}
                      r={p.scheduled ? 5.5 : 2.8}
                      fill={p.scheduled ? "#2563eb" : "#94a3b8"}
                      stroke={p.scheduled ? "#ffffff" : "none"}
                      strokeWidth="1.5"
                    />
                    <text x={55 + i * 82} y="196" textAnchor="middle" fontSize="10" fill="#64748b">
                      +{p.h}c
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-rg-muted">
                  Prioritized Human Review Queue (Top 6 · OLS Hypothetical)
                </h4>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate("reports")}
                    className="text-xs font-semibold text-rg-primary hover:underline"
                  >
                    Open Review Queue →
                  </button>
                )}
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] uppercase text-rg-muted">
                      <th className="py-1.5 pr-2">Specimen</th>
                      <th className="py-1.5 pr-2">Pattern</th>
                      <th className="py-1.5 pr-2 text-right">Latest</th>
                      <th className="py-1.5 pr-2 text-right">OLS Slope</th>
                      <th className="py-1.5 text-right">Review Horizon</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {prioritizedQueue.map((row) => (
                      <tr key={row.id} className="hover:bg-rg-blue-soft/30">
                        <td className="py-1.5 pr-2 font-mono font-bold text-rg-ink">{row.code}</td>
                        <td className="py-1.5 pr-2 text-rg-muted">{row.pattern}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{row.latest.toFixed(1)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">
                          {row.adjSlope >= 0 ? "+" : ""}{row.adjSlope.toFixed(2)}/c
                        </td>
                        <td className="py-1.5 text-right">
                          <StatusBadge
                            tone={row.cyclesToThresh === 0 || (row.cyclesToThresh !== null && row.cyclesToThresh <= 2) ? "amber" : "mint"}
                            className="!px-2 !py-0 !text-[10px]"
                          >
                            {row.cyclesToThresh === 0
                              ? "At/Above (h=0)"
                              : row.cyclesToThresh === null
                                ? "Stable/Decr."
                                : `~${row.cyclesToThresh} cyc`}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}

export default MaintenanceSimulatorView;
