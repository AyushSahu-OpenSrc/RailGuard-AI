import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  ApiError,
  downloadTrendExport,
  fetchDatasets,
  fetchTrendRunDetail,
  fetchTrendRuns,
  flagTrackForReview,
  runTrendAnalysis,
} from "../api";
import { ChartIcon, TableIcon } from "./Icons";
import { AlertBanner, TabBar } from "./ui";
import type {
  DatasetBatch,
  TrendClassification,
  TrendRunDetail,
  TrendRunSummary,
  TrendTrackResult,
  UserProfile,
} from "../types";

interface TrendAnalysisViewProps {
  user: UserProfile;
  initialBatchId?: string | null;
  initialSpecimenCode?: string | null;
  onBatchChange?: (batchId: string) => void;
}

type TrendTab = "overview" | "series" | "cohorts" | "history";
type CohortDim = "defect_family" | "zone_label" | "specimen_type";

const TREND_PILL: Record<TrendClassification, string> = {
  ACCELERATING_GROWTH: "bg-rose-100 text-rose-800",
  STEADY_GROWTH: "bg-amber-100 text-amber-800",
  POSSIBLE_GROWTH_NOISY: "bg-rg-lavender text-rg-lavender-accent",
  STABLE_WITHIN_NOISE: "bg-rg-mint text-rg-mint-accent",
  DECREASING_OR_ARTIFACT: "bg-sky-100 text-sky-800",
  VOLATILE_OR_ANOMALOUS: "bg-orange-100 text-orange-800",
  INSUFFICIENT_DATA: "bg-slate-100 text-slate-600",
};

const TREND_LABEL_SHORT: Record<TrendClassification, string> = {
  ACCELERATING_GROWTH: "Accelerating",
  STEADY_GROWTH: "Steady Growth",
  POSSIBLE_GROWTH_NOISY: "Noisy Growth",
  STABLE_WITHIN_NOISE: "Stable (Noise)",
  DECREASING_OR_ARTIFACT: "Drop / Artifact",
  VOLATILE_OR_ANOMALOUS: "Volatile",
  INSUFFICIENT_DATA: "Insufficient (<3)",
};

const NOISE_PILL: Record<string, string> = {
  WITHIN_NOISE: "bg-slate-100 text-slate-600",
  ABOVE_NOISE_GROWTH: "bg-amber-100 text-amber-800",
  ABOVE_NOISE_DROP: "bg-sky-100 text-sky-800",
};

function fmtNum(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return val.toFixed(digits);
}

export function TrendAnalysisView({
  user,
  initialBatchId = null,
  initialSpecimenCode = null,
  onBatchChange,
}: TrendAnalysisViewProps) {
  const canReview = user.permissions.includes("review:write");
  const [tab, setTab] = useState<TrendTab>("overview");

  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [divisionScope, setDivisionScope] = useState("ALL");
  const [groupingMode, setGroupingMode] = useState<"TRACK_DEFECT_UID" | "SPECIMEN_CODE">(
    "TRACK_DEFECT_UID",
  );
  const [noiseFloor, setNoiseFloor] = useState(2.5);
  const [changeThreshold, setChangeThreshold] = useState(8.0);
  const [alpha, setAlpha] = useState(0.05);

  const [detail, setDetail] = useState<TrendRunDetail | null>(null);
  const [history, setHistory] = useState<TrendRunSummary[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const [changeOnly, setChangeOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialSpecimenCode ?? "");
  const [cohortDim, setCohortDim] = useState<CohortDim>("defect_family");
  const [cohortViewMode, setCohortViewMode] = useState<"chart" | "table">("chart");
  const [rationale, setRationale] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const list = await fetchTrendRuns();
      setHistory(list);
    } catch {
      // handled silently on init
    }
  }, []);

  useEffect(() => {
    Promise.all([fetchDatasets(), fetchTrendRuns()])
      .then(([dsList, runList]) => {
        setBatches(dsList);
        setHistory(runList);
        const chosen =
          initialBatchId && dsList.some((b) => b.id === initialBatchId)
            ? initialBatchId
            : (dsList[0]?.id ?? "");
        if (chosen) {
          setBatchId(chosen);
        }
        if (runList[0]) {
          return fetchTrendRunDetail(runList[0].id).then((d) => {
            setDetail(d);
            setSelectedTrackId(d.tracks[0]?.id ?? null);
          });
        }
        return undefined;
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load trend workspace.");
      });
  }, [initialBatchId]);

  const availableDivisions = useMemo(() => {
    const chosen = batches.find((b) => b.id === batchId);
    const divs = chosen?.division_scopes ?? [];
    return ["ALL", ...divs];
  }, [batches, batchId]);

  async function handleRun() {
    if (!batchId) {
      setError("Select a synthetic or authorized dataset batch first.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runTrendAnalysis({
        dataset_batch_id: batchId,
        division_scope: divisionScope === "ALL" ? null : divisionScope,
        grouping_mode: groupingMode,
        noise_floor: noiseFloor,
        significance_alpha: alpha,
        change_threshold: changeThreshold,
      });
      setDetail(res);
      setSelectedTrackId(res.tracks[0]?.id ?? null);
      setNotice(
        `Completed trend run ${res.analysis_code} (${String(res.summary_json.total_tracks ?? 0)} tracks analyzed).`,
      );
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Trend analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadHistorical(runId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchTrendRunDetail(runId);
      setDetail(res);
      setSelectedTrackId(res.tracks[0]?.id ?? null);
      setTab("overview");
      setNotice(`Loaded saved analysis ${res.analysis_code}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load saved trend run.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFlagReview(track: TrendTrackResult) {
    if (!detail) return;
    const text = rationale.trim();
    if (text.length < 5) {
      setError("Provide a short engineering rationale (at least 5 characters) before flagging.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await flagTrackForReview(detail.id, track.id, text);
      setDetail({
        ...detail,
        tracks: detail.tracks.map((t) => (t.id === updated.id ? updated : t)),
      });
      setRationale("");
      setNotice(`Flagged ${track.track_key} for human engineering review.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to flag track for review.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format: "csv" | "json") {
    if (!detail) return;
    setError(null);
    try {
      await downloadTrendExport(detail.id, detail.analysis_code, format);
      setNotice(`Exported ${detail.analysis_code}.${format} with synthetic provenance header.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Export failed.");
    }
  }

  const filteredTracks = useMemo(() => {
    if (!detail) return [];
    const q = searchQuery.trim().toLowerCase();
    return detail.tracks.filter((t) => {
      if (classFilter !== "ALL" && t.trend_classification !== classFilter) return false;
      if (changeOnly && !t.change_detected) return false;
      if (
        q &&
        !t.track_key.toLowerCase().includes(q) &&
        !(t.specimen_code ?? "").toLowerCase().includes(q) &&
        !t.defect_family.toLowerCase().includes(q) &&
        !t.zone_label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [detail, classFilter, changeOnly, searchQuery]);

  const selectedTrack = useMemo(() => {
    if (!detail) return null;
    return detail.tracks.find((t) => t.id === selectedTrackId) ?? detail.tracks[0] ?? null;
  }, [detail, selectedTrackId]);

  const seriesChartData = useMemo(() => {
    if (!selectedTrack) return [];
    return selectedTrack.points.map((p) => ({
      run: `R${p.run_sequence}`,
      runSeq: p.run_sequence,
      size: p.size_index,
      fitted: p.fitted_size,
      amplitude: p.amplitude_index,
      envelopeRange:
        p.envelope_lower !== null && p.envelope_upper !== null
          ? [p.envelope_lower, p.envelope_upper]
          : null,
      severity: p.severity_label,
    }));
  }, [selectedTrack]);

  const cohortChartData = useMemo(() => {
    if (!detail) return [];
    return detail.cohorts
      .filter((c) => c.dimension === cohortDim)
      .map((c) => ({
        name: c.cohort_value.replace(/_SIM|_VIRTUAL/g, ""),
        meanSlope: c.mean_theil_sen_slope ?? 0,
        medianSlope: c.median_theil_sen_slope ?? 0,
        growing: c.growing_count,
        changes: c.change_event_tracks,
      }));
  }, [detail, cohortDim]);

  const summary = detail?.summary_json ?? {};
  const growingCount =
    Number(summary.accelerating_tracks ?? 0) + Number(summary.steady_growth_tracks ?? 0);

  return (
    <div className="space-y-5">
      {/* Control Panel */}
      <section className="rg-glass rounded-3xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Statistical Growth & Change-Point Engine
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-rg-ink">
              Theil-Sen Slope, Mann-Kendall Test & Two-Sided CUSUM
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Dimensionless synthetic demo indices only — minimum 3 clean observations required
              before computing trend significance. Never used for autonomous safety actions.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!detail || busy}
              onClick={() => void handleExport("csv")}
              className="rg-btn-secondary !py-2 !text-xs disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              disabled={!detail || busy}
              onClick={() => void handleExport("json")}
              className="rg-btn-secondary !py-2 !text-xs disabled:opacity-50"
            >
              Export JSON
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="block lg:col-span-2">
            <span className="text-[11px] font-semibold text-slate-600">Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchId(nextId);
                setDetail(null);
                setSelectedTrackId(null);
                setDivisionScope("ALL");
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
            <span className="text-[11px] font-semibold text-slate-600">Division Scope</span>
            <select
              value={divisionScope}
              onChange={(e) => setDivisionScope(e.target.value)}
              className="rg-input mt-1"
            >
              {availableDivisions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-600">Grouping Key</span>
            <select
              value={groupingMode}
              onChange={(e) =>
                setGroupingMode(e.target.value as "TRACK_DEFECT_UID" | "SPECIMEN_CODE")
              }
              className="rg-input mt-1"
            >
              <option value="TRACK_DEFECT_UID">Track Defect UID</option>
              <option value="SPECIMEN_CODE">Specimen Code</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-600">Noise Floor (idx)</span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="25"
              value={noiseFloor}
              onChange={(e) => setNoiseFloor(Number(e.target.value) || 2.5)}
              className="rg-input mt-1"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-600">Change Threshold</span>
            <input
              type="number"
              step="1"
              min="1"
              max="60"
              value={changeThreshold}
              onChange={(e) => setChangeThreshold(Number(e.target.value) || 8.0)}
              className="rg-input mt-1"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <label className="block w-36">
            <span className="text-[11px] font-semibold text-slate-600">Alpha (α)</span>
            <select
              value={String(alpha)}
              onChange={(e) => setAlpha(Number(e.target.value))}
              className="rg-input mt-1"
            >
              <option value="0.01">0.01 (Strict)</option>
              <option value="0.05">0.05 (Standard)</option>
              <option value="0.1">0.10 (Exploratory)</option>
            </select>
          </label>

          <button
            type="button"
            disabled={busy || !batchId}
            onClick={() => void handleRun()}
            className="rg-btn-primary disabled:opacity-50"
          >
            {busy ? "Analyzing…" : "Run Trend Analysis"}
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
      </section>

      {/* Tabs */}
      <TabBar<TrendTab>
        ariaLabel="Trend analysis sections"
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview & Tracks" },
          { id: "series", label: "Track Time Series" },
          { id: "cohorts", label: "Transitions & Cohorts" },
          { id: "history", label: `Analysis History (${history.length})` },
        ]}
      />

      {/* KPI Cards */}
      {detail && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rg-glass rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Analyzed Tracks
            </p>
            <p className="mt-1 text-2xl font-bold text-rg-ink">
              {String(summary.total_tracks ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {String(summary.usable_tracks ?? 0)} usable (≥3 pts)
            </p>
          </div>
          <div className="rg-glass rounded-2xl border border-amber-200/60 bg-amber-50/50 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
              Growing / Accel.
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{growingCount}</p>
            <p className="mt-0.5 text-[11px] text-amber-700">
              {String(summary.accelerating_tracks ?? 0)} accelerating
            </p>
          </div>
          <div className="rg-glass rounded-2xl border border-rose-200/60 bg-rose-50/50 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
              Change Events
            </p>
            <p className="mt-1 text-2xl font-bold text-rose-900">
              {String(summary.total_change_events ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-700">
              across {String(summary.change_event_tracks ?? 0)} tracks
            </p>
          </div>
          <div className="rg-glass rounded-2xl border border-violet-200/60 bg-rg-lavender/50 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-rg-lavender-accent">
              Noisy / Artifact
            </p>
            <p className="mt-1 text-2xl font-bold text-violet-950">
              {Number(summary.noisy_growth_tracks ?? 0) +
                Number(summary.artifact_or_volatile_tracks ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-rg-lavender-accent">
              {String(summary.escalated_tracks ?? 0)} demo escalations
            </p>
          </div>
          <div className="rg-glass rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Insufficient (&lt;3)
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-800">
              {String(summary.insufficient_data_tracks ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              excl. {String(summary.excluded_duplicates ?? 0)} dup /{" "}
              {String(summary.excluded_missing ?? 0)} miss
            </p>
          </div>
        </section>
      )}

      {!detail && (
        <section className="rg-glass rounded-3xl p-8 text-center">
          <p className="text-sm font-semibold text-rg-ink">
            No trend analysis run loaded yet.
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Choose a synthetic dataset batch above and click{" "}
            <span className="font-semibold">Run Trend Analysis</span> to compute growth rates,
            Mann-Kendall significance, CUSUM change events, and severity transitions.
          </p>
        </section>
      )}

      {/* TAB 1: OVERVIEW & TRACKS */}
      {detail && tab === "overview" && (
        <section className="rg-glass rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-rg-ink">
                Track Classification Summary — {detail.analysis_code}
              </h3>
              <p className="text-[11px] text-slate-500">
                Grouping: {detail.grouping_mode} · Scope: {detail.division_scope} · Noise ±
                {detail.noise_floor} · Change ≥{detail.change_threshold} · α={detail.significance_alpha}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                placeholder="Search track, specimen, family…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rg-input !w-56 !py-1.5 !text-xs"
              />
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rg-input !w-44 !py-1.5 !text-xs"
              >
                <option value="ALL">All classifications</option>
                <option value="ACCELERATING_GROWTH">Accelerating</option>
                <option value="STEADY_GROWTH">Steady Growth</option>
                <option value="POSSIBLE_GROWTH_NOISY">Noisy Growth</option>
                <option value="STABLE_WITHIN_NOISE">Stable (Noise)</option>
                <option value="DECREASING_OR_ARTIFACT">Drop / Artifact</option>
                <option value="VOLATILE_OR_ANOMALOUS">Volatile</option>
                <option value="INSUFFICIENT_DATA">Insufficient (&lt;3)</option>
              </select>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={changeOnly}
                  onChange={(e) => setChangeOnly(e.target.checked)}
                />
                Changes only
              </label>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">Track / Specimen</th>
                  <th className="py-2.5 pr-3">Family & Zone</th>
                  <th className="py-2.5 pr-3">Classification</th>
                  <th className="py-2.5 pr-3 text-right">Theil-Sen / Run</th>
                  <th className="py-2.5 pr-3 text-right">R² / MK p</th>
                  <th className="py-2.5 pr-3 text-center">Pts (Excl.)</th>
                  <th className="py-2.5 pr-3 text-center">Change</th>
                  <th className="py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTracks.map((tr) => (
                  <tr
                    key={tr.id}
                    className={`transition hover:bg-blue-50/40 ${
                      selectedTrack?.id === tr.id ? "bg-blue-50/60" : ""
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-rg-ink">{tr.track_key}</p>
                      <p className="text-[11px] text-slate-500">
                        {tr.specimen_code ?? "Unlinked"} · {tr.division_scope}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-700">{tr.defect_family}</p>
                      <p className="text-[11px] text-slate-500">
                        {tr.zone_label} · {tr.latest_severity}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          TREND_PILL[tr.trend_classification]
                        }`}
                      >
                        {TREND_LABEL_SHORT[tr.trend_classification]}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-800">
                      {tr.theil_sen_slope_per_run !== null
                        ? `${tr.theil_sen_slope_per_run >= 0 ? "+" : ""}${fmtNum(tr.theil_sen_slope_per_run)}`
                        : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-600">
                      {fmtNum(tr.ols_r_squared)} / {fmtNum(tr.mk_p_value, 3)}
                    </td>
                    <td className="py-2.5 pr-3 text-center text-slate-700">
                      {tr.usable_points}{" "}
                      {(tr.excluded_duplicates > 0 || tr.excluded_missing > 0) && (
                        <span className="text-[11px] text-amber-700">
                          (-{tr.excluded_duplicates + tr.excluded_missing})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      {tr.change_detected ? (
                        <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          {tr.change_event_count} evt
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTrackId(tr.id);
                          setTab("series");
                        }}
                        className="rounded-lg bg-blue-100/80 px-2.5 py-1 text-[11px] font-semibold text-blue-800 transition hover:bg-blue-200/80"
                      >
                        View Series
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredTracks.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No tracks match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: TRACK TIME SERIES */}
      {detail && tab === "series" && selectedTrack && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <section className="rg-glass rounded-3xl p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                  Longitudinal Progression (Dimensionless Demo Index)
                </p>
                <h3 className="text-base font-bold text-rg-ink">
                  {selectedTrack.track_key} — {selectedTrack.defect_family}
                </h3>
              </div>
              <select
                aria-label="Select track"
                value={selectedTrack.id}
                onChange={(e) => setSelectedTrackId(e.target.value)}
                className="rg-input !w-56 !py-1.5 !text-xs"
              >
                {detail.tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.track_key} ({TREND_LABEL_SHORT[t.trend_classification]})
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={seriesChartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="run" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(255,255,255,0.95)",
                      border: "1px solid #CBD5E1",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: "11px" }} />
                  <Area
                    type="monotone"
                    dataKey="envelopeRange"
                    name="Noise Envelope"
                    fill="#BFDBFE"
                    stroke="#93C5FD"
                    strokeWidth={0.5}
                    fillOpacity={0.45}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="fitted"
                    name="OLS Trend Line"
                    stroke="#7C3AED"
                    strokeDasharray="5 4"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="size"
                    name="Size Index"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#2563EB" }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="amplitude"
                    name="Amplitude Index"
                    stroke="#059669"
                    strokeWidth={1.8}
                    dot={{ r: 3, fill: "#059669" }}
                    isAnimationActive={false}
                  />
                  {selectedTrack.change_events.map((evt, idx) => (
                    <ReferenceDot
                      key={`${evt.event_type}-${idx}`}
                      x={`R${evt.run_sequence}`}
                      y={evt.current_size}
                      r={6}
                      fill="#E11D48"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      ifOverflow="extendDomain"
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[580px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="py-2 pr-2">Run</th>
                    <th className="py-2 pr-2 text-right">Size Idx</th>
                    <th className="py-2 pr-2 text-right">Δ / Run</th>
                    <th className="py-2 pr-2 text-right">Δ / 90d</th>
                    <th className="py-2 pr-2 text-right">Δ / Exp</th>
                    <th className="py-2 pr-2">Severity</th>
                    <th className="py-2">Noise Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedTrack.points.map((pt) => (
                    <tr key={pt.obs_id}>
                      <td className="py-2 pr-2 font-semibold text-rg-ink">
                        R{pt.run_sequence}{" "}
                        <span className="font-normal text-slate-400">({pt.obs_code})</span>
                      </td>
                      <td className="py-2 pr-2 text-right font-mono">{fmtNum(pt.size_index)}</td>
                      <td className="py-2 pr-2 text-right font-mono">
                        {fmtNum(pt.delta_size_per_run)}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono">
                        {fmtNum(pt.delta_size_per_90d)}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono">
                        {fmtNum(pt.delta_size_per_exposure, 3)}
                      </td>
                      <td className="py-2 pr-2 text-[11px] font-medium text-slate-700">
                        {pt.severity_label}
                      </td>
                      <td className="py-2">
                        {pt.noise_status ? (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              NOISE_PILL[pt.noise_status] ?? "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {pt.noise_status.replace(/_/g, " ")}
                          </span>
                        ) : (
                          <span className="text-slate-400">Baseline</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rg-glass rounded-3xl p-5">
              <span
                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                  TREND_PILL[selectedTrack.trend_classification]
                }`}
              >
                {TREND_LABEL_SHORT[selectedTrack.trend_classification]}
              </span>
              <p className="mt-3 text-xs leading-relaxed text-slate-700">
                {selectedTrack.explanation_text}
              </p>

              <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Theil-Sen</dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.theil_sen_slope_per_run)} /run
                  </dd>
                </div>
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">OLS R²</dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.ols_r_squared, 3)}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">MK Z / p</dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.mk_z_score)} / {fmtNum(selectedTrack.mk_p_value, 3)}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Slope / Exp</dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.slope_per_exposure, 3)}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">
                    Residual <span className="normal-case">σ</span>
                  </dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.residual_std)}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/75 p-2.5">
                  <dt className="text-[10px] font-semibold uppercase text-slate-500">Total Δ</dt>
                  <dd className="mt-0.5 font-mono font-bold text-rg-ink">
                    {fmtNum(selectedTrack.total_size_change)}
                  </dd>
                </div>
              </dl>

              {selectedTrack.change_events.length > 0 && (
                <div className="mt-4 space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                    Detected Change Events
                  </h4>
                  {selectedTrack.change_events.map((evt, idx) => (
                    <div
                      key={`${evt.event_type}-${idx}`}
                      className="rounded-xl border border-rose-200/80 bg-rose-50/80 p-2.5 text-[11px] text-rose-900"
                    >
                      <p className="font-bold">
                        {evt.event_type.replace(/_/g, " ")} · R{evt.run_sequence}
                      </p>
                      <p className="mt-0.5">{evt.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rg-glass rounded-3xl p-5">
              <h4 className="text-xs font-bold text-rg-ink">Human Review Escalation</h4>
              <p className="mt-1 text-[11px] text-slate-600">
                Flags this track in the Human Review Queue without modifying original USFD
                observations.
              </p>
              {selectedTrack.flagged_review_id ? (
                <div className="mt-3 rounded-xl bg-rg-mint px-3 py-2 text-xs font-semibold text-rg-mint-accent">
                  Flagged for review (ID: {selectedTrack.flagged_review_id.slice(0, 8)}…)
                </div>
              ) : canReview && selectedTrack.specimen_id ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    rows={2}
                    placeholder="Enter engineering review rationale…"
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    className="rg-input text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFlagReview(selectedTrack)}
                    className="rg-btn-primary w-full !py-2 !text-xs disabled:opacity-50"
                  >
                    Flag for Human Review
                  </button>
                </div>
              ) : (
                <p className="mt-3 text-[11px] text-slate-500">
                  {selectedTrack.specimen_id
                    ? "Requires engineer_reviewer or security_admin permission."
                    : "Unlinked track cannot be attached to a specimen review record."}
                </p>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* TAB 3: TRANSITIONS & COHORTS */}
      {detail && tab === "cohorts" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="rg-glass rounded-3xl p-5">
            <h3 className="text-sm font-bold text-rg-ink">
              Illustrative Demo Severity Transition Matrix
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {detail.transition_matrix.total_transitions} successive pairs ·{" "}
              {detail.transition_matrix.escalation_count} escalations ·{" "}
              {detail.transition_matrix.deescalation_count} drops ·{" "}
              {detail.transition_matrix.unchanged_count} unchanged
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-center text-xs">
                <thead>
                  <tr className="text-[11px] text-slate-500">
                    <th className="py-2 text-left">From \ To</th>
                    {detail.transition_matrix.labels.map((lbl) => (
                      <th key={lbl} className="px-2 py-2">
                        {lbl.replace("_DEMO", "")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.transition_matrix.labels.map((src) => (
                    <tr key={src}>
                      <th className="py-2.5 pr-2 text-left text-[11px] font-semibold text-slate-700">
                        {src.replace("_DEMO", "")}
                      </th>
                      {detail.transition_matrix.labels.map((dst) => {
                        const cnt = detail.transition_matrix.counts[src]?.[dst] ?? 0;
                        const prob = detail.transition_matrix.probabilities[src]?.[dst] ?? 0;
                        const bg =
                          cnt === 0
                            ? "bg-slate-50 text-slate-400"
                            : prob >= 0.6
                              ? "bg-blue-200/80 text-blue-950 font-bold"
                              : prob >= 0.25
                                ? "bg-rg-lavender text-rg-lavender-accent font-semibold"
                                : "bg-rg-mint text-rg-mint-accent font-semibold";
                        return (
                          <td key={dst} className="p-1">
                            <div className={`rounded-xl px-2 py-2 ${bg}`}>
                              <div>{cnt}</div>
                              <div className="text-[10px] opacity-80">
                                {Math.round(prob * 100)}%
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              NOTE: OBS_DEMO, REM_DEMO, and IMR_DEMO are illustrative dimensionless bins, not
              official railway maintenance thresholds.
            </p>
          </section>

          <section className="rg-glass rounded-3xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rg-ink">Cohort Slope Comparison</h3>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-white/85 p-0.5">
                  <button
                    type="button"
                    aria-label="Chart view"
                    aria-pressed={cohortViewMode === "chart"}
                    onClick={() => setCohortViewMode("chart")}
                    className={`rounded-lg p-1.5 transition ${
                      cohortViewMode === "chart"
                        ? "bg-rg-blue/70 text-blue-900"
                        : "text-rg-muted hover:text-rg-ink"
                    }`}
                  >
                    <ChartIcon className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Accessible table view"
                    aria-pressed={cohortViewMode === "table"}
                    onClick={() => setCohortViewMode("table")}
                    className={`rounded-lg p-1.5 transition ${
                      cohortViewMode === "table"
                        ? "bg-rg-blue/70 text-blue-900"
                        : "text-rg-muted hover:text-rg-ink"
                    }`}
                  >
                    <TableIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
                <select
                  value={cohortDim}
                  onChange={(e) => setCohortDim(e.target.value as CohortDim)}
                  className="rg-input !w-40 !py-1.5 !text-xs"
                >
                  <option value="defect_family">By Defect Family</option>
                  <option value="zone_label">By Zone</option>
                  <option value="specimen_type">By Specimen Type</option>
                </select>
              </div>
            </div>
            {cohortViewMode === "chart" ? (
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cohortChartData} margin={{ top: 8, right: 12, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#475569" }}
                      interval={0}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(255,255,255,0.95)",
                        border: "1px solid #BFDBFE",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend verticalAlign="top" height={30} wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="meanSlope"
                      name="Mean Theil-Sen Slope"
                      fill="#93C5FD"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="medianSlope"
                      name="Median Slope"
                      fill="#C4B5FD"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                      <th className="py-2 pr-2">Cohort</th>
                      <th className="py-2 pr-2 text-right">Mean Slope</th>
                      <th className="py-2 pr-2 text-right">Median Slope</th>
                      <th className="py-2 pr-2 text-right">Growing</th>
                      <th className="py-2 text-right">Change Tracks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cohortChartData.map((row) => (
                      <tr key={row.name}>
                        <td className="py-2 pr-2 font-semibold text-rg-ink">{row.name}</td>
                        <td className="py-2 pr-2 text-right font-mono">{fmtNum(row.meanSlope)}</td>
                        <td className="py-2 pr-2 text-right font-mono">{fmtNum(row.medianSlope)}</td>
                        <td className="py-2 pr-2 text-right tabular-nums">{row.growing}</td>
                        <td className="py-2 text-right tabular-nums">{row.changes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: ANALYSIS HISTORY */}
      {tab === "history" && (
        <section className="rg-glass rounded-3xl p-5">
          <h3 className="text-sm font-bold text-rg-ink">Saved Trend Analysis Runs</h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Analysis Code</th>
                  <th className="py-2 pr-3">Batch</th>
                  <th className="py-2 pr-3">Scope</th>
                  <th className="py-2 pr-3">Params (Noise / Chg / α)</th>
                  <th className="py-2 pr-3 text-center">Tracks</th>
                  <th className="py-2 pr-3">Created</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 font-semibold text-rg-ink">{h.analysis_code}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{h.batch_code ?? "—"}</td>
                    <td className="py-2.5 pr-3">{h.division_scope}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                      ±{h.noise_floor} / ≥{h.change_threshold} / {h.significance_alpha}
                    </td>
                    <td className="py-2.5 pr-3 text-center">
                      {String(h.summary_json.total_tracks ?? 0)}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {new Date(h.created_at).toISOString().slice(0, 16).replace("T", " ")}Z
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleLoadHistorical(h.id)}
                        className="rounded-lg bg-blue-100 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-200"
                      >
                        Load
                      </button>
                    </td>
                  </tr>
                ))}
                {history.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No saved trend runs yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
