import { useEffect, useMemo, useState } from "react";

import { ApiError, fetchDatasets, fetchTwinSpecimens } from "../api";
import type { AppView, DatasetBatch, TwinSpecimenItem } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface MaintenanceSimulatorViewProps {
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
  onNavigate?: (view: AppView) => void;
}

export function MaintenanceSimulatorView({
  initialBatchId = null,
  onBatchChange,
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDatasets()
      .then((list) => {
        setBatches(list);
        if (initialBatchId && list.some((b) => b.id === initialBatchId)) {
          setBatchId(initialBatchId);
        } else if (list[0]) {
          setBatchId(list[0].id);
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load batches."));
  }, [initialBatchId]);

  useEffect(() => {
    if (!batchId) return;
    fetchTwinSpecimens(batchId)
      .then((res) => {
        setSpecimens(res.specimens);
        setSelectedId((prev) =>
          prev && res.specimens.some((s) => s.id === prev) ? prev : (res.specimens[0]?.id ?? ""),
        );
      })
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not load specimens."),
      );
  }, [batchId]);

  const specimen = useMemo(
    () => specimens.find((s) => s.id === selectedId) ?? specimens[0] ?? null,
    [specimens, selectedId],
  );

  // Hypothetical transparent linear projection derived from selected specimen history
  const sim = useMemo(() => {
    if (!specimen || specimen.timeline.length < 2) return null;
    const tl = specimen.timeline;
    const first = tl[0]!;
    const last = tl[tl.length - 1]!;
    const span = Math.max(1, tl.length - 1);
    const baseSlope = Math.max(0.5, (last.size_index - first.size_index) / span);
    const adjSlope = baseSlope * trafficFactor * (1 - interventionDamping);
    const horizon = 6;
    const pts = Array.from({ length: horizon + 1 }, (_, h) => {
      const baseline = Math.min(100, last.size_index + baseSlope * h);
      const scenario = Math.min(100, last.size_index + adjSlope * h);
      const ciHalf = 3.2 + h * 1.45;
      return {
        h,
        baseline,
        scenario,
        low: Math.max(0, scenario - ciHalf),
        high: Math.min(100, scenario + ciHalf),
      };
    });
    const baseCross = pts.find((p) => p.h > 0 && p.baseline >= thresholdIdx)?.h ?? null;
    const scenCross = pts.find((p) => p.h > 0 && p.scenario >= thresholdIdx)?.h ?? null;
    return { baseSlope, adjSlope, pts, baseCross, scenCross };
  }, [specimen, trafficFactor, interventionDamping, thresholdIdx]);

  const prioritizedQueue = useMemo(() => {
    return specimens
      .map((s) => {
        if (s.timeline.length < 2) return null;
        const f = s.timeline[0]!;
        const l = s.timeline[s.timeline.length - 1]!;
        const slope = Math.max(0, (l.size_index - f.size_index) / Math.max(1, s.timeline.length - 1));
        const adjSlope = slope * trafficFactor * (1 - interventionDamping);
        const cyclesToThresh =
          l.size_index >= thresholdIdx
            ? 0
            : adjSlope > 0.05
              ? Math.ceil((thresholdIdx - l.size_index) / adjSlope)
              : 99;
        return {
          id: s.id,
          code: s.specimen_code,
          type: s.specimen_type.replace("_VIRTUAL", ""),
          latest: l.size_index,
          adjSlope,
          cyclesToThresh,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.cyclesToThresh - b.cyclesToThresh)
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
              Explore hypothetical synthetic traffic, inspection cadence, and intervention damping
              assumptions. Every output requires human engineering review.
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
              onChange={(e) => setSelectedId(e.target.value)}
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

      {!specimen || !sim ? (
        <EmptyState
          title="Select a dataset batch with multi-run history"
          description="At least 2 synthetic inspection cycles are required to run hypothetical what-if projections."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <GlassCard className="space-y-4">
            <h3 className="text-sm font-bold text-rg-ink">Hypothetical Parameters</h3>
            <label className="block text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-rg-ink">Traffic Loading Proxy</span>
                <span className="font-mono font-bold text-rg-primary">{trafficFactor.toFixed(2)}×</span>
              </div>
              <input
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
                  −{Math.round(interventionDamping * 100)}% slope
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.5}
                step={0.05}
                value={interventionDamping}
                onChange={(e) => setInterventionDamping(Number(e.target.value))}
                className="mt-1.5 w-full accent-emerald-600"
              />
            </label>

            <div className="rounded-2xl border border-rg-blue/60 bg-rg-blue-soft/45 p-3 text-[11px] text-blue-950">
              <p className="font-bold">Mathematical Assumption</p>
              <p className="mt-1">
                <code>adj_slope = base_slope × traffic_proxy × (1 − damping)</code>. Purely
                illustrative sensitivity model — not calibrated to physical GMT fatigue laws.
              </p>
            </div>
          </GlassCard>

          <GlassCard className="lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rg-ink">
                Scenario Projection — {specimen.specimen_code}
              </h3>
              <div className="flex flex-wrap gap-2 text-xs">
                <StatusBadge tone="slate">
                  Baseline Cross: {sim.baseCross ? `+${sim.baseCross} cyc` : ">6 cyc"}
                </StatusBadge>
                <StatusBadge tone="blue">
                  What-If Cross: {sim.scenCross ? `+${sim.scenCross} cyc` : ">6 cyc"}
                </StatusBadge>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-rg-blue/50 bg-rg-canvas p-4">
              <svg viewBox="0 0 600 210" className="h-52 w-full" role="img" aria-label="What-if scenario projection chart">
                <line x1="45" y1="180" x2="570" y2="180" stroke="#cbd5e1" strokeWidth="1.5" />
                <line x1="45" y1="20" x2="45" y2="180" stroke="#cbd5e1" strokeWidth="1.5" />
                {/* Hypothetical threshold line */}
                <line
                  x1="45"
                  x2="570"
                  y1={180 - thresholdIdx * 1.5}
                  y2={180 - thresholdIdx * 1.5}
                  stroke="#d97706"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <text x="52" y={175 - thresholdIdx * 1.5} fontSize="10" fill="#b45309">
                  Hypothetical Threshold ({thresholdIdx} idx)
                </text>
                {/* Uncertainty band */}
                <polygon
                  fill="#dbeafe"
                  fillOpacity="0.65"
                  points={[
                    ...sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.high * 1.5).toFixed(1)}`),
                    ...[...sim.pts].reverse().map((p, i) => `${(55 + (sim.pts.length - 1 - i) * 82).toFixed(1)},${(180 - p.low * 1.5).toFixed(1)}`),
                  ].join(" ")}
                />
                {/* Baseline projection */}
                <polyline
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  points={sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.baseline * 1.5).toFixed(1)}`).join(" ")}
                />
                {/* What-If projection */}
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  points={sim.pts.map((p, i) => `${(55 + i * 82).toFixed(1)},${(180 - p.scenario * 1.5).toFixed(1)}`).join(" ")}
                />
                {sim.pts.map((p, i) => (
                  <g key={p.h}>
                    <circle cx={55 + i * 82} cy={180 - p.scenario * 1.5} r={i % inspectionFreq === 0 ? 4.5 : 2.5} fill="#2563eb" />
                    <text x={55 + i * 82} y="196" textAnchor="middle" fontSize="10" fill="#64748b">
                      +{p.h}c
                    </text>
                  </g>
                ))}
              </svg>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-rg-muted">
                  Prioritized Human Review Queue (Top 6 · Hypothetical)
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
                      <th className="py-1.5 pr-2">Type</th>
                      <th className="py-1.5 pr-2 text-right">Latest (idx)</th>
                      <th className="py-1.5 pr-2 text-right">Adj. Slope</th>
                      <th className="py-1.5 text-right">Est. Review Horizon</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {prioritizedQueue.map((row) => (
                      <tr key={row.id} className="hover:bg-rg-blue-soft/30">
                        <td className="py-1.5 pr-2 font-mono font-bold text-rg-ink">{row.code}</td>
                        <td className="py-1.5 pr-2 text-rg-muted">{row.type}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">{row.latest.toFixed(1)}</td>
                        <td className="py-1.5 pr-2 text-right font-mono">+{row.adjSlope.toFixed(2)}/c</td>
                        <td className="py-1.5 text-right">
                          <StatusBadge tone={row.cyclesToThresh <= 2 ? "amber" : "mint"} className="!px-2 !py-0 !text-[10px]">
                            {row.cyclesToThresh === 0 ? "At Threshold" : row.cyclesToThresh >= 99 ? "Low Rate" : `~${row.cyclesToThresh} cyc`}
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
