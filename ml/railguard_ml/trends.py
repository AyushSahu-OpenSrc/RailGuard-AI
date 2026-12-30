"""Phase 08 Defect Growth Trend Analysis & Statistical Change Detection Engine.

Pure-Python, zero-external-dependency longitudinal analytics using:
- Step-by-step growth rates (per inspection cycle, per 90-day window, per exposure index)
- Ordinary Least Squares (OLS) slope, R², and residual standard error
- Robust Theil-Sen median pairwise slope
- Non-parametric Mann-Kendall monotonic trend test (S, Var(S), Z, two-sided p-value)
- Two-sided CUSUM / Page-Hinkley step-change detector + MAD-based delta outlier flagger
- Illustrative demo severity transition matrix (OBS_DEMO -> REM_DEMO -> IMR_DEMO)
- Cohort summaries by defect family, zone, and virtual specimen type

IMPORTANT:
- Operates on dimensionless synthetic demo indices unless explicitly supplied
  authorized research data.
- Minimum observation guard (< 3 clean points -> INSUFFICIENT_DATA).
- Never extrapolates field safety limits or autonomous maintenance decisions.
"""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

TrendLabel = Literal[
    "ACCELERATING_GROWTH",
    "STEADY_GROWTH",
    "POSSIBLE_GROWTH_NOISY",
    "STABLE_WITHIN_NOISE",
    "DECREASING_OR_ARTIFACT",
    "VOLATILE_OR_ANOMALOUS",
    "INSUFFICIENT_DATA",
]

StepNoiseStatus = Literal["WITHIN_NOISE", "ABOVE_NOISE_GROWTH", "ABOVE_NOISE_DROP"]

ChangeEventType = Literal[
    "POSITIVE_STEP_JUMP",
    "NEGATIVE_STEP_DROP",
    "ACCELERATION_SHIFT",
    "DELTA_OUTLIER",
]

SEVERITY_ORDER: tuple[str, ...] = ("OBS_DEMO", "REM_DEMO", "IMR_DEMO", "UNKNOWN_DEMO")
_SEVERITY_RANK: dict[str, int] = {"OBS_DEMO": 0, "REM_DEMO": 1, "IMR_DEMO": 2}


@dataclass(frozen=True)
class LongitudinalPoint:
    """Single historical observation supplied to the longitudinal trend engine."""

    obs_id: str
    obs_code: str
    track_key: str
    specimen_id: str | None
    specimen_code: str | None
    specimen_type: str
    division_scope: str
    zone_label: str
    defect_family: str
    severity_label: str
    run_sequence: int
    run_date: datetime
    exposure_index: float | None
    size_index: float | None
    amplitude_index: float | None
    is_duplicate_flag: bool = False
    has_missing_data_flag: bool = False


@dataclass(frozen=True)
class AnalyzedPoint:
    """Per-observation enriched point returned to APIs and charts."""

    obs_id: str
    obs_code: str
    run_sequence: int
    run_date_iso: str
    exposure_index: float | None
    size_index: float
    amplitude_index: float | None
    severity_label: str
    fitted_size: float | None
    envelope_upper: float | None
    envelope_lower: float | None
    delta_size: float | None
    delta_size_per_run: float | None
    delta_size_per_90d: float | None
    delta_size_per_exposure: float | None
    delta_amplitude_per_run: float | None
    noise_status: StepNoiseStatus | None


@dataclass(frozen=True)
class ChangeEvent:
    """Detected statistical change-point or outlier event."""

    event_type: ChangeEventType
    run_sequence: int
    obs_code: str
    previous_size: float
    current_size: float
    delta_size: float
    score: float
    message: str


@dataclass(frozen=True)
class TrackTrendResult:
    """Longitudinal trend and change-detection output for one tracked defect/specimen."""

    track_key: str
    specimen_id: str | None
    specimen_code: str | None
    latest_obs_id: str | None
    specimen_type: str
    division_scope: str
    zone_label: str
    defect_family: str
    usable_points: int
    excluded_duplicates: int
    excluded_missing: int
    latest_size_index: float | None
    latest_severity: str
    total_size_change: float | None
    ols_slope_per_run: float | None
    ols_intercept: float | None
    ols_r_squared: float | None
    theil_sen_slope_per_run: float | None
    slope_per_exposure: float | None
    slope_per_90d: float | None
    residual_std: float | None
    mk_s_stat: int | None
    mk_z_score: float | None
    mk_p_value: float | None
    trend_classification: TrendLabel
    change_detected: bool
    change_events: list[ChangeEvent] = field(default_factory=list)
    max_severity_escalated: bool = False
    points: list[AnalyzedPoint] = field(default_factory=list)
    explanation_text: str = ""


@dataclass(frozen=True)
class CohortSummary:
    """Aggregated longitudinal metrics for a categorical cohort."""

    dimension: Literal["defect_family", "zone_label", "specimen_type"]
    cohort_value: str
    track_count: int
    usable_track_count: int
    insufficient_data_count: int
    growing_count: int
    accelerating_count: int
    noisy_or_artifact_count: int
    change_event_tracks: int
    escalated_tracks: int
    mean_theil_sen_slope: float | None
    median_theil_sen_slope: float | None


@dataclass(frozen=True)
class TransitionMatrixResult:
    """Counts and row-normalized probabilities across illustrative demo severities."""

    labels: list[str]
    counts: dict[str, dict[str, int]]
    probabilities: dict[str, dict[str, float]]
    total_transitions: int
    escalation_count: int
    deescalation_count: int
    unchanged_count: int


@dataclass(frozen=True)
class BatchTrendAnalysis:
    """Complete Phase 08 analysis output across all tracks in a batch/scope."""

    track_results: list[TrackTrendResult]
    transition_matrix: TransitionMatrixResult
    cohorts: list[CohortSummary]
    summary: dict[str, int | float | str | None]


def _normal_two_sided_pvalue(z: float) -> float:
    """Two-sided p-value from standard normal using math.erfc."""
    return max(0.0, min(1.0, math.erfc(abs(z) / math.sqrt(2.0))))


def _ols_fit(xs: list[float], ys: list[float]) -> tuple[float, float, float, float] | None:
    """Compute (slope, intercept, r_squared, residual_std) using ordinary least squares."""
    n = len(xs)
    if n < 2:
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx <= 1e-12:
        return None
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    slope = sxy / sxx
    intercept = my - slope * mx
    sst = sum((y - my) ** 2 for y in ys)
    sse = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys, strict=True))
    r_squared = 1.0 if sst <= 1e-12 else max(0.0, min(1.0, 1.0 - (sse / sst)))
    residual_std = math.sqrt(sse / (n - 2)) if n >= 3 else 0.0
    return slope, intercept, r_squared, residual_std


def _theil_sen_slope(xs: list[float], ys: list[float]) -> float | None:
    """Robust non-parametric median pairwise slope."""
    slopes: list[float] = []
    n = len(xs)
    for i in range(n):
        for j in range(i + 1, n):
            dx = xs[j] - xs[i]
            if abs(dx) > 1e-12:
                slopes.append((ys[j] - ys[i]) / dx)
    if not slopes:
        return None
    return float(statistics.median(slopes))


def _mann_kendall(ys: list[float]) -> tuple[int, float, float]:
    """Non-parametric Mann-Kendall monotonic trend test with tie-corrected variance."""
    n = len(ys)
    s_stat = 0
    for i in range(n - 1):
        for j in range(i + 1, n):
            diff = ys[j] - ys[i]
            if diff > 1e-12:
                s_stat += 1
            elif diff < -1e-12:
                s_stat -= 1

    # Tie correction
    value_counts: dict[float, int] = defaultdict(int)
    for y in ys:
        value_counts[round(y, 6)] += 1
    tie_term = sum(t * (t - 1) * (2 * t + 5) for t in value_counts.values() if t > 1)
    var_s = (n * (n - 1) * (2 * n + 5) - tie_term) / 18.0
    if var_s <= 1e-12:
        return s_stat, 0.0, 1.0

    if s_stat > 0:
        z = (s_stat - 1.0) / math.sqrt(var_s)
    elif s_stat < 0:
        z = (s_stat + 1.0) / math.sqrt(var_s)
    else:
        z = 0.0
    return s_stat, round(z, 4), round(_normal_two_sided_pvalue(z), 5)


def _detect_changes(
    clean_pts: list[LongitudinalPoint],
    deltas: list[float],
    *,
    noise_floor: float,
    change_threshold: float,
) -> list[ChangeEvent]:
    """Detect step-jumps (two-sided CUSUM) and isolated MAD delta outliers."""
    events: list[ChangeEvent] = []
    if not deltas:
        return events

    drift = noise_floor * 0.4
    pos_cusum = 0.0
    neg_cusum = 0.0
    recorded_seqs: set[tuple[str, int]] = set()

    for idx, d in enumerate(deltas):
        prev_pt = clean_pts[idx]
        curr_pt = clean_pts[idx + 1]
        assert prev_pt.size_index is not None and curr_pt.size_index is not None

        pos_cusum = max(0.0, pos_cusum + (d - drift))
        neg_cusum = min(0.0, neg_cusum + (d + drift))

        if d >= change_threshold or pos_cusum >= change_threshold * 1.25:
            score = round(max(d, pos_cusum), 3)
            events.append(
                ChangeEvent(
                    event_type="POSITIVE_STEP_JUMP",
                    run_sequence=curr_pt.run_sequence,
                    obs_code=curr_pt.obs_code,
                    previous_size=round(prev_pt.size_index, 3),
                    current_size=round(curr_pt.size_index, 3),
                    delta_size=round(d, 3),
                    score=score,
                    message=(
                        f"Upward step change (+{d:.2f} idx) exceeds change threshold "
                        f"({change_threshold:.2f}); review for accelerated growth."
                    ),
                )
            )
            recorded_seqs.add(("POS", curr_pt.run_sequence))
            pos_cusum = 0.0

        if d <= -change_threshold or neg_cusum <= -change_threshold * 1.25:
            score = round(max(abs(d), abs(neg_cusum)), 3)
            events.append(
                ChangeEvent(
                    event_type="NEGATIVE_STEP_DROP",
                    run_sequence=curr_pt.run_sequence,
                    obs_code=curr_pt.obs_code,
                    previous_size=round(prev_pt.size_index, 3),
                    current_size=round(curr_pt.size_index, 3),
                    delta_size=round(d, 3),
                    score=score,
                    message=(
                        f"Sharp negative drop ({d:.2f} idx); verify calibration, "
                        "probe coupling, or unrecorded maintenance reset."
                    ),
                )
            )
            recorded_seqs.add(("NEG", curr_pt.run_sequence))
            neg_cusum = 0.0

    # Acceleration shift check (requires >= 3 step deltas -> >= 4 points)
    if len(deltas) >= 3:
        earlier_mean = sum(deltas[:-1]) / len(deltas[:-1])
        latest = deltas[-1]
        accel_diff = latest - earlier_mean
        if latest > noise_floor and accel_diff >= max(noise_floor, 0.45 * abs(earlier_mean) + 1.0):
            prev_pt = clean_pts[-2]
            curr_pt = clean_pts[-1]
            assert prev_pt.size_index is not None and curr_pt.size_index is not None
            events.append(
                ChangeEvent(
                    event_type="ACCELERATION_SHIFT",
                    run_sequence=curr_pt.run_sequence,
                    obs_code=curr_pt.obs_code,
                    previous_size=round(prev_pt.size_index, 3),
                    current_size=round(curr_pt.size_index, 3),
                    delta_size=round(latest, 3),
                    score=round(accel_diff, 3),
                    message=(
                        f"Latest cycle delta (+{latest:.2f}) exceeds prior mean "
                        f"({earlier_mean:.2f}) by +{accel_diff:.2f} idx."
                    ),
                )
            )

    # Robust modified Z-score (MAD) outlier check on deltas
    if len(deltas) >= 3:
        med = float(statistics.median(deltas))
        abs_devs = [abs(d - med) for d in deltas]
        mad = float(statistics.median(abs_devs))
        if mad > 1e-6:
            for idx, d in enumerate(deltas):
                mz = 0.6745 * (d - med) / mad
                curr_pt = clean_pts[idx + 1]
                prev_pt = clean_pts[idx]
                assert prev_pt.size_index is not None and curr_pt.size_index is not None
                if (
                    abs(mz) >= 3.5
                    and ("POS", curr_pt.run_sequence) not in recorded_seqs
                    and ("NEG", curr_pt.run_sequence) not in recorded_seqs
                ):
                    events.append(
                        ChangeEvent(
                            event_type="DELTA_OUTLIER",
                            run_sequence=curr_pt.run_sequence,
                            obs_code=curr_pt.obs_code,
                            previous_size=round(prev_pt.size_index, 3),
                            current_size=round(curr_pt.size_index, 3),
                            delta_size=round(d, 3),
                            score=round(abs(mz), 3),
                            message=(
                                f"Robust MAD outlier delta ({d:+.2f} idx, modified Z={mz:+.2f})."
                            ),
                        )
                    )

    return events


def _classify_trend(
    *,
    usable_n: int,
    theil_sen: float | None,
    r_squared: float | None,
    mk_p: float | None,
    deltas: list[float],
    change_events: list[ChangeEvent],
    noise_floor: float,
    alpha: float,
) -> tuple[TrendLabel, str]:
    """Transparent rule-based classification with minimum-observation guard."""
    if usable_n < 3 or theil_sen is None:
        return (
            "INSUFFICIENT_DATA",
            f"Only {usable_n} usable clean observation(s); at least 3 required for trend testing.",
        )

    has_neg_drop = any(e.event_type == "NEGATIVE_STEP_DROP" for e in change_events)
    has_accel = any(e.event_type == "ACCELERATION_SHIFT" for e in change_events)
    has_pos_jump = any(e.event_type == "POSITIVE_STEP_JUMP" for e in change_events)
    stat_sig = mk_p is not None and mk_p <= alpha
    strong_fit = r_squared is not None and r_squared >= 0.72

    if has_neg_drop and (has_pos_jump or abs(theil_sen) < noise_floor):
        return (
            "VOLATILE_OR_ANOMALOUS",
            "Mixed sharp drops/jumps detected; review for probe coupling, noise, or asset reset.",
        )

    if theil_sen < -noise_floor * 0.4 and (stat_sig or strong_fit or has_neg_drop):
        return (
            "DECREASING_OR_ARTIFACT",
            (
                f"Downward trend (Theil-Sen {theil_sen:+.2f}/run, MK p={mk_p}); "
                "physical flaws rarely shrink — verify measurement consistency or maintenance."
            ),
        )

    if theil_sen >= noise_floor * 0.5 and (stat_sig or strong_fit):
        if has_accel or (
            len(deltas) >= 3 and deltas[-1] >= (sum(deltas[:-1]) / len(deltas[:-1])) + noise_floor
        ):
            return (
                "ACCELERATING_GROWTH",
                (
                    f"Statistically supported accelerating growth "
                    f"(Theil-Sen {theil_sen:+.2f}/run, R²={r_squared:.2f}, MK p={mk_p})."
                ),
            )
        return (
            "STEADY_GROWTH",
            (
                f"Statistically supported upward trend "
                f"(Theil-Sen {theil_sen:+.2f}/run, R²={r_squared:.2f}, MK p={mk_p})."
            ),
        )

    if theil_sen >= noise_floor * 0.2:
        return (
            "POSSIBLE_GROWTH_NOISY",
            (
                f"Positive slope ({theil_sen:+.2f}/run) but insufficient monotonic significance "
                f"(MK p={mk_p}, R²={r_squared:.2f}) — collect additional inspections."
            ),
        )

    return (
        "STABLE_WITHIN_NOISE",
        (
            f"Slope ({theil_sen:+.2f}/run) remains within illustrative noise envelope "
            f"(±{noise_floor:.2f} idx)."
        ),
    )


def analyze_track(
    track_key: str,
    raw_points: list[LongitudinalPoint],
    *,
    noise_floor: float = 2.5,
    significance_alpha: float = 0.05,
    change_threshold: float = 8.0,
) -> TrackTrendResult:
    """Analyze a single defect/specimen longitudinal sequence."""
    ordered_raw = sorted(raw_points, key=lambda p: (p.run_sequence, p.run_date, p.obs_code))
    excluded_dups = 0
    excluded_missing = 0
    clean: list[LongitudinalPoint] = []

    for pt in ordered_raw:
        if pt.is_duplicate_flag:
            excluded_dups += 1
            continue
        if pt.size_index is None:
            excluded_missing += 1
            continue
        clean.append(pt)

    ref = clean[-1] if clean else ordered_raw[-1]
    usable_n = len(clean)
    xs = [float(p.run_sequence) for p in clean]
    ys = [float(p.size_index) for p in clean if p.size_index is not None]

    # Step-by-step deltas
    deltas: list[float] = []
    for i in range(1, usable_n):
        prev_y = ys[i - 1]
        curr_y = ys[i]
        deltas.append(curr_y - prev_y)

    ols = _ols_fit(xs, ys) if usable_n >= 3 else None
    ols_slope = round(ols[0], 4) if ols else None
    ols_intercept = round(ols[1], 4) if ols else None
    ols_r2 = round(ols[2], 4) if ols else None
    residual_std = round(ols[3], 4) if ols else None

    theil_sen_raw = _theil_sen_slope(xs, ys) if usable_n >= 3 else None
    theil_sen = round(theil_sen_raw, 4) if theil_sen_raw is not None else None

    # Exposure & time slopes (when valid spanning values exist)
    exp_pairs = [
        (float(p.exposure_index), float(p.size_index))
        for p in clean
        if p.exposure_index is not None and p.size_index is not None
    ]
    slope_exp = None
    if len(exp_pairs) >= 3:
        ex_s = _theil_sen_slope([a for a, _ in exp_pairs], [b for _, b in exp_pairs])
        slope_exp = round(ex_s, 4) if ex_s is not None else None

    slope_90d = None
    if usable_n >= 3:
        t0 = clean[0].run_date
        days = [(p.run_date - t0).total_seconds() / 86400.0 for p in clean]
        ts_day = _theil_sen_slope(days, ys)
        if ts_day is not None:
            slope_90d = round(ts_day * 90.0, 4)

    mk_s: int | None = None
    mk_z: float | None = None
    mk_p: float | None = None
    if usable_n >= 3:
        mk_s, mk_z, mk_p = _mann_kendall(ys)

    change_events = _detect_changes(
        clean, deltas, noise_floor=noise_floor, change_threshold=change_threshold
    )

    label, explanation = _classify_trend(
        usable_n=usable_n,
        theil_sen=theil_sen_raw,
        r_squared=ols[2] if ols else None,
        mk_p=mk_p,
        deltas=deltas,
        change_events=change_events,
        noise_floor=noise_floor,
        alpha=significance_alpha,
    )

    # Check demo severity escalation across clean points
    ranks = [_SEVERITY_RANK[p.severity_label] for p in clean if p.severity_label in _SEVERITY_RANK]
    escalated = len(ranks) >= 2 and max(ranks) > ranks[0]

    # Build enriched points with fitted values and noise envelope
    envelope_band = max(noise_floor, (residual_std or 0.0) * 1.5)
    analyzed_pts: list[AnalyzedPoint] = []
    for i, pt in enumerate(clean):
        assert pt.size_index is not None
        fitted = (ols[1] + ols[0] * float(pt.run_sequence)) if ols else None
        if i == 0:
            d_size = d_per_run = d_per_90 = d_per_exp = d_amp = None
            n_status: StepNoiseStatus | None = None
        else:
            prev = clean[i - 1]
            assert prev.size_index is not None
            d_size = round(pt.size_index - prev.size_index, 3)
            d_seq = pt.run_sequence - prev.run_sequence
            d_per_run = round(d_size / d_seq, 3) if d_seq > 0 else None
            d_days = (pt.run_date - prev.run_date).total_seconds() / 86400.0
            d_per_90 = round((d_size / d_days) * 90.0, 3) if d_days > 0 else None
            if prev.exposure_index is not None and pt.exposure_index is not None:
                d_exp = pt.exposure_index - prev.exposure_index
                d_per_exp = round(d_size / d_exp, 4) if d_exp > 0 else None
            else:
                d_per_exp = None
            if (
                prev.amplitude_index is not None
                and pt.amplitude_index is not None
                and d_seq > 0
            ):
                d_amp = round((pt.amplitude_index - prev.amplitude_index) / d_seq, 3)
            else:
                d_amp = None
            if d_size > noise_floor:
                n_status = "ABOVE_NOISE_GROWTH"
            elif d_size < -noise_floor:
                n_status = "ABOVE_NOISE_DROP"
            else:
                n_status = "WITHIN_NOISE"

        analyzed_pts.append(
            AnalyzedPoint(
                obs_id=pt.obs_id,
                obs_code=pt.obs_code,
                run_sequence=pt.run_sequence,
                run_date_iso=pt.run_date.isoformat(),
                exposure_index=pt.exposure_index,
                size_index=round(pt.size_index, 3),
                amplitude_index=round(pt.amplitude_index, 3)
                if pt.amplitude_index is not None
                else None,
                severity_label=pt.severity_label,
                fitted_size=round(fitted, 3) if fitted is not None else None,
                envelope_upper=round(fitted + envelope_band, 3) if fitted is not None else None,
                envelope_lower=round(max(0.0, fitted - envelope_band), 3)
                if fitted is not None
                else None,
                delta_size=d_size,
                delta_size_per_run=d_per_run,
                delta_size_per_90d=d_per_90,
                delta_size_per_exposure=d_per_exp,
                delta_amplitude_per_run=d_amp,
                noise_status=n_status,
            )
        )

    total_change = round(ys[-1] - ys[0], 3) if usable_n >= 2 else None

    return TrackTrendResult(
        track_key=track_key,
        specimen_id=ref.specimen_id,
        specimen_code=ref.specimen_code,
        latest_obs_id=ref.obs_id,
        specimen_type=ref.specimen_type,
        division_scope=ref.division_scope,
        zone_label=ref.zone_label,
        defect_family=ref.defect_family,
        usable_points=usable_n,
        excluded_duplicates=excluded_dups,
        excluded_missing=excluded_missing,
        latest_size_index=round(ys[-1], 3) if usable_n >= 1 else None,
        latest_severity=ref.severity_label,
        total_size_change=total_change,
        ols_slope_per_run=ols_slope,
        ols_intercept=ols_intercept,
        ols_r_squared=ols_r2,
        theil_sen_slope_per_run=theil_sen,
        slope_per_exposure=slope_exp,
        slope_per_90d=slope_90d,
        residual_std=residual_std,
        mk_s_stat=mk_s,
        mk_z_score=mk_z,
        mk_p_value=mk_p,
        trend_classification=label,
        change_detected=len(change_events) > 0,
        change_events=change_events,
        max_severity_escalated=escalated,
        points=analyzed_pts,
        explanation_text=explanation,
    )


def compute_transition_matrix(tracks: list[TrackTrendResult]) -> TransitionMatrixResult:
    """Build successive severity transition count and probability matrix."""
    labels = list(SEVERITY_ORDER)
    counts: dict[str, dict[str, int]] = {
        src: {dst: 0 for dst in labels} for src in labels
    }
    total = 0
    escalations = 0
    deescalations = 0
    unchanged = 0

    for tr in tracks:
        pts = tr.points
        for i in range(1, len(pts)):
            src = pts[i - 1].severity_label
            dst = pts[i].severity_label
            if src not in counts:
                src = "UNKNOWN_DEMO"
            if dst not in counts[src]:
                dst = "UNKNOWN_DEMO"
            counts[src][dst] += 1
            total += 1
            if src in _SEVERITY_RANK and dst in _SEVERITY_RANK:
                if _SEVERITY_RANK[dst] > _SEVERITY_RANK[src]:
                    escalations += 1
                elif _SEVERITY_RANK[dst] < _SEVERITY_RANK[src]:
                    deescalations += 1
                else:
                    unchanged += 1
            elif src == dst:
                unchanged += 1

    probs: dict[str, dict[str, float]] = {}
    for src in labels:
        row_sum = sum(counts[src].values())
        probs[src] = {
            dst: round(counts[src][dst] / row_sum, 4) if row_sum > 0 else 0.0
            for dst in labels
        }

    return TransitionMatrixResult(
        labels=labels,
        counts=counts,
        probabilities=probs,
        total_transitions=total,
        escalation_count=escalations,
        deescalation_count=deescalations,
        unchanged_count=unchanged,
    )


def _compute_cohorts(tracks: list[TrackTrendResult]) -> list[CohortSummary]:
    """Aggregate growth metrics by defect_family, zone_label, and specimen_type."""
    cohorts: list[CohortSummary] = []
    dims: tuple[Literal["defect_family", "zone_label", "specimen_type"], ...] = (
        "defect_family",
        "zone_label",
        "specimen_type",
    )
    for dim in dims:
        grouped: dict[str, list[TrackTrendResult]] = defaultdict(list)
        for tr in tracks:
            grouped[str(getattr(tr, dim))].append(tr)
        for val in sorted(grouped):
            items = grouped[val]
            slopes = [
                tr.theil_sen_slope_per_run
                for tr in items
                if tr.theil_sen_slope_per_run is not None
            ]
            cohorts.append(
                CohortSummary(
                    dimension=dim,
                    cohort_value=val,
                    track_count=len(items),
                    usable_track_count=sum(1 for tr in items if tr.usable_points >= 3),
                    insufficient_data_count=sum(
                        1 for tr in items if tr.trend_classification == "INSUFFICIENT_DATA"
                    ),
                    growing_count=sum(
                        1
                        for tr in items
                        if tr.trend_classification in ("STEADY_GROWTH", "ACCELERATING_GROWTH")
                    ),
                    accelerating_count=sum(
                        1 for tr in items if tr.trend_classification == "ACCELERATING_GROWTH"
                    ),
                    noisy_or_artifact_count=sum(
                        1
                        for tr in items
                        if tr.trend_classification
                        in (
                            "POSSIBLE_GROWTH_NOISY",
                            "DECREASING_OR_ARTIFACT",
                            "VOLATILE_OR_ANOMALOUS",
                        )
                    ),
                    change_event_tracks=sum(1 for tr in items if tr.change_detected),
                    escalated_tracks=sum(1 for tr in items if tr.max_severity_escalated),
                    mean_theil_sen_slope=round(sum(slopes) / len(slopes), 4) if slopes else None,
                    median_theil_sen_slope=round(float(statistics.median(slopes)), 4)
                    if slopes
                    else None,
                )
            )
    return cohorts


def analyze_batch_trends(
    points: list[LongitudinalPoint],
    *,
    noise_floor: float = 2.5,
    significance_alpha: float = 0.05,
    change_threshold: float = 8.0,
) -> BatchTrendAnalysis:
    """Run full longitudinal growth, transition matrix, and cohort analysis."""
    grouped: dict[str, list[LongitudinalPoint]] = defaultdict(list)
    for pt in points:
        grouped[pt.track_key].append(pt)

    results = [
        analyze_track(
            key,
            pts,
            noise_floor=noise_floor,
            significance_alpha=significance_alpha,
            change_threshold=change_threshold,
        )
        for key, pts in sorted(grouped.items())
    ]

    transitions = compute_transition_matrix(results)
    cohorts = _compute_cohorts(results)

    usable_slopes = [
        r.theil_sen_slope_per_run for r in results if r.theil_sen_slope_per_run is not None
    ]
    counts_by_label: dict[str, int] = defaultdict(int)
    for r in results:
        counts_by_label[r.trend_classification] += 1

    summary: dict[str, int | float | str | None] = {
        "total_tracks": len(results),
        "usable_tracks": sum(1 for r in results if r.usable_points >= 3),
        "insufficient_data_tracks": counts_by_label["INSUFFICIENT_DATA"],
        "accelerating_tracks": counts_by_label["ACCELERATING_GROWTH"],
        "steady_growth_tracks": counts_by_label["STEADY_GROWTH"],
        "noisy_growth_tracks": counts_by_label["POSSIBLE_GROWTH_NOISY"],
        "stable_tracks": counts_by_label["STABLE_WITHIN_NOISE"],
        "artifact_or_volatile_tracks": (
            counts_by_label["DECREASING_OR_ARTIFACT"] + counts_by_label["VOLATILE_OR_ANOMALOUS"]
        ),
        "change_event_tracks": sum(1 for r in results if r.change_detected),
        "total_change_events": sum(len(r.change_events) for r in results),
        "escalated_tracks": sum(1 for r in results if r.max_severity_escalated),
        "excluded_duplicates": sum(r.excluded_duplicates for r in results),
        "excluded_missing": sum(r.excluded_missing for r in results),
        "mean_theil_sen_slope": (
            round(sum(usable_slopes) / len(usable_slopes), 4) if usable_slopes else None
        ),
        "median_theil_sen_slope": (
            round(float(statistics.median(usable_slopes)), 4) if usable_slopes else None
        ),
        "provenance_note": (
            "SYNTHETIC STATISTICAL EVALUATION ONLY: Dimensionless demo indices and "
            "illustrative OBS/REM/IMR tags — not validated railway safety thresholds."
        ),
    }

    return BatchTrendAnalysis(
        track_results=results,
        transition_matrix=transitions,
        cohorts=cohorts,
        summary=summary,
    )
