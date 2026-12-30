"""Deterministic run-on-run USFD defect matching & synthetic evaluation engine.

All distances and sizes are dimensionless research indices. Ambiguous, duplicate-involved,
low-confidence, or inconsistent-identity pairs are explicitly flagged for human review
and NEVER silently merged.
"""

from dataclasses import dataclass
from typing import Literal

MatchAlgorithm = Literal["EXACT_ID", "GREEDY_PROXIMITY", "OPTIMAL_HUNGARIAN"]
MatchStatus = Literal[
    "MATCHED",
    "NEW_OBSERVATION",
    "MISSING_FROM_TARGET",
    "AMBIGUOUS_REVIEW_REQUIRED",
]

_INF_COST = 1e6
_AUTO_CONFIDENCE_THRESHOLD = 0.62


@dataclass(frozen=True)
class ObservationRecord:
    """Normalized dimensionless observation input for record linkage."""

    obs_id: str
    obs_code: str
    specimen_code: str | None
    track_defect_uid: str | None
    chainage_index: float
    zone_label: str
    defect_family: str
    severity_label: str
    size_index: float | None
    amplitude_index: float | None
    is_duplicate_flag: bool = False
    has_missing_data_flag: bool = False
    data_source_type: str = "synthetic"


@dataclass(frozen=True)
class MatchOutcome:
    """Traceable linkage outcome between baseline and target observations."""

    baseline_obs_id: str | None
    target_obs_id: str | None
    match_status: MatchStatus
    match_method: MatchAlgorithm
    confidence_score: float
    spatial_delta: float | None
    size_delta: float | None
    amplitude_delta: float | None
    reason_text: str
    is_duplicate_involved: bool
    has_missing_data: bool
    inconsistent_asset_ref: bool
    ground_truth_correct: bool | None


@dataclass(frozen=True)
class SyntheticEvaluationMetrics:
    """Evaluation strictly against synthetic ground-truth IDs (NOT real railway accuracy)."""

    precision: float
    recall: float
    f1_score: float
    false_match_rate: float
    unmatched_record_rate: float
    true_positives: int
    false_positives: int
    false_negatives: int
    total_ground_truth_pairs: int
    provenance_note: str = (
        "SYNTHETIC EVALUATION ONLY: Measured against generated track_defect_uid labels; "
        "not real-world railway validation."
    )


def _pair_score_and_reason(
    base: ObservationRecord,
    tgt: ObservationRecord,
    *,
    chainage_tolerance: float,
) -> tuple[float, float, str, bool]:
    """Return (cost, confidence [0..1], reason_text, inconsistent_asset_ref)."""
    spatial_delta = abs(tgt.chainage_index - base.chainage_index)
    if spatial_delta > chainage_tolerance:
        return _INF_COST, 0.0, "Outside chainage tolerance window.", False

    spatial_sim = max(0.0, 1.0 - (spatial_delta / max(chainage_tolerance, 1e-6)))
    same_specimen = bool(
        base.specimen_code and tgt.specimen_code and base.specimen_code == tgt.specimen_code
    )
    inconsistent_ref = bool(
        base.specimen_code and tgt.specimen_code and base.specimen_code != tgt.specimen_code
    )
    same_zone = base.zone_label == tgt.zone_label
    same_family = base.defect_family == tgt.defect_family

    # Weighted transparent composite similarity (0..1)
    confidence = (
        0.42 * spatial_sim
        + (0.28 if same_specimen else 0.0)
        + (0.16 if same_zone else 0.0)
        + (0.14 if same_family else 0.0)
    )
    if inconsistent_ref:
        confidence *= 0.45
    if base.is_duplicate_flag or tgt.is_duplicate_flag:
        confidence *= 0.72
    if base.has_missing_data_flag or tgt.has_missing_data_flag:
        confidence *= 0.88

    confidence = round(max(0.0, min(1.0, confidence)), 4)
    cost = round(1.0 - confidence, 6)

    parts = [f"Δch={spatial_delta:.3f}"]
    if same_specimen:
        parts.append("same specimen")
    elif inconsistent_ref:
        parts.append("conflicting specimen refs")
    else:
        parts.append("missing specimen ref")
    parts.append("same zone" if same_zone else "diff zone")
    parts.append("same family" if same_family else "diff family")
    if base.is_duplicate_flag or tgt.is_duplicate_flag:
        parts.append("duplicate flagged")
    if base.has_missing_data_flag or tgt.has_missing_data_flag:
        parts.append("missing value flagged")

    return cost, confidence, "; ".join(parts), inconsistent_ref


def hungarian_min_cost_assignment(cost_matrix: list[list[float]]) -> list[tuple[int, int]]:
    """Exact pure-Python Kuhn-Munkres (Hungarian) algorithm for rectangular matrices.

    Returns optimal (row_index, col_index) pairs minimizing total cost.
    """
    n_rows = len(cost_matrix)
    if n_rows == 0:
        return []
    n_cols = len(cost_matrix[0])
    if n_cols == 0:
        return []

    transposed = n_rows > n_cols
    if transposed:
        work = [[cost_matrix[r][c] for r in range(n_rows)] for c in range(n_cols)]
        n, m = n_cols, n_rows
    else:
        work = [list(row) for row in cost_matrix]
        n, m = n_rows, n_cols

    u = [0.0] * (n + 1)
    v = [0.0] * (m + 1)
    p = [0] * (m + 1)
    way = [0] * (m + 1)

    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [float("inf")] * (m + 1)
        used = [False] * (m + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = float("inf")
            j1 = 0
            for j in range(1, m + 1):
                if not used[j]:
                    cur = work[i0 - 1][j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(0, m + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    pairs: list[tuple[int, int]] = []
    for j in range(1, m + 1):
        if p[j] != 0:
            r, c = p[j] - 1, j - 1
            pairs.append((c, r) if transposed else (r, c))
    return sorted(pairs)


def _gt_correct(base: ObservationRecord, tgt: ObservationRecord) -> bool | None:
    if not base.track_defect_uid or not tgt.track_defect_uid:
        return None
    return base.track_defect_uid == tgt.track_defect_uid


def match_observations(
    baseline: list[ObservationRecord],
    target: list[ObservationRecord],
    *,
    algorithm: MatchAlgorithm = "OPTIMAL_HUNGARIAN",
    chainage_tolerance: float = 1.5,
    ambiguity_margin: float = 0.08,
) -> list[MatchOutcome]:
    """Match baseline and target observations using a transparent research algorithm."""
    n_b = len(baseline)
    n_t = len(target)

    # Precompute similarity matrices
    cost_mat: list[list[float]] = []
    conf_mat: list[list[float]] = []
    reason_mat: list[list[str]] = []
    incons_mat: list[list[bool]] = []
    for b in baseline:
        c_row: list[float] = []
        cf_row: list[float] = []
        rs_row: list[str] = []
        ic_row: list[bool] = []
        for t in target:
            cost, conf, reason, incons = _pair_score_and_reason(
                b, t, chainage_tolerance=chainage_tolerance
            )
            if algorithm == "EXACT_ID":
                exact_ok = bool(
                    b.specimen_code
                    and t.specimen_code
                    and b.specimen_code == t.specimen_code
                    and b.zone_label == t.zone_label
                    and not b.is_duplicate_flag
                    and not t.is_duplicate_flag
                )
                if not exact_ok:
                    cost, conf, reason = _INF_COST, 0.0, "No exact specimen+zone match."
            c_row.append(cost)
            cf_row.append(conf)
            rs_row.append(reason)
            ic_row.append(incons)
        cost_mat.append(c_row)
        conf_mat.append(cf_row)
        reason_mat.append(rs_row)
        incons_mat.append(ic_row)

    selected_pairs: list[tuple[int, int]] = []
    if algorithm in ("EXACT_ID", "GREEDY_PROXIMITY"):
        candidates: list[tuple[float, int, int]] = []
        for i in range(n_b):
            for j in range(n_t):
                if cost_mat[i][j] < _INF_COST:
                    candidates.append((cost_mat[i][j], i, j))
        candidates.sort(key=lambda item: (item[0], item[1], item[2]))
        used_b: set[int] = set()
        used_t: set[int] = set()
        for _cost, i, j in candidates:
            if i not in used_b and j not in used_t:
                used_b.add(i)
                used_t.add(j)
                selected_pairs.append((i, j))
    else:
        raw_pairs = hungarian_min_cost_assignment(cost_mat)
        selected_pairs = [(i, j) for i, j in raw_pairs if cost_mat[i][j] < _INF_COST]

    matched_b: set[int] = set()
    matched_t: set[int] = set()
    outcomes: list[MatchOutcome] = []

    for i, j in selected_pairs:
        matched_b.add(i)
        matched_t.add(j)
        b = baseline[i]
        t = target[j]
        conf = conf_mat[i][j]
        incons = incons_mat[i][j]
        dup = b.is_duplicate_flag or t.is_duplicate_flag
        miss = b.has_missing_data_flag or t.has_missing_data_flag

        # Detect close runner-up or competing duplicate candidate for ambiguity flagging
        runner_up = 0.0
        competing_dup = False
        for jj in range(n_t):
            if jj != j and cost_mat[i][jj] < _INF_COST:
                runner_up = max(runner_up, conf_mat[i][jj])
                if target[jj].is_duplicate_flag:
                    competing_dup = True
        for ii in range(n_b):
            if ii != i and cost_mat[ii][j] < _INF_COST:
                runner_up = max(runner_up, conf_mat[ii][j])
                if baseline[ii].is_duplicate_flag:
                    competing_dup = True

        ambiguous_margin = runner_up > 0 and (conf - runner_up) < ambiguity_margin
        dup_flag = dup or competing_dup
        needs_review = conf < _AUTO_CONFIDENCE_THRESHOLD or ambiguous_margin or dup_flag or incons
        status: MatchStatus = "AMBIGUOUS_REVIEW_REQUIRED" if needs_review else "MATCHED"
        reason = reason_mat[i][j]
        if competing_dup and not dup:
            reason += "; competing duplicate candidate in tolerance window"
        if ambiguous_margin:
            reason += f"; close runner-up (gap {conf - runner_up:.3f} < {ambiguity_margin:.2f})"
        if conf < _AUTO_CONFIDENCE_THRESHOLD:
            reason += "; below auto-match confidence threshold"

        size_delta = (
            round(t.size_index - b.size_index, 3)
            if t.size_index is not None and b.size_index is not None
            else None
        )
        amp_delta = (
            round(t.amplitude_index - b.amplitude_index, 3)
            if t.amplitude_index is not None and b.amplitude_index is not None
            else None
        )

        outcomes.append(
            MatchOutcome(
                baseline_obs_id=b.obs_id,
                target_obs_id=t.obs_id,
                match_status=status,
                match_method=algorithm,
                confidence_score=conf,
                spatial_delta=round(t.chainage_index - b.chainage_index, 3),
                size_delta=size_delta,
                amplitude_delta=amp_delta,
                reason_text=reason,
                is_duplicate_involved=dup_flag,
                has_missing_data=miss,
                inconsistent_asset_ref=incons,
                ground_truth_correct=_gt_correct(b, t),
            )
        )

    for i, b in enumerate(baseline):
        if i not in matched_b:
            outcomes.append(
                MatchOutcome(
                    baseline_obs_id=b.obs_id,
                    target_obs_id=None,
                    match_status="MISSING_FROM_TARGET",
                    match_method=algorithm,
                    confidence_score=0.0,
                    spatial_delta=None,
                    size_delta=None,
                    amplitude_delta=None,
                    reason_text="No compatible target observation found within tolerance.",
                    is_duplicate_involved=b.is_duplicate_flag,
                    has_missing_data=b.has_missing_data_flag,
                    inconsistent_asset_ref=False,
                    ground_truth_correct=None,
                )
            )

    for j, t in enumerate(target):
        if j not in matched_t:
            outcomes.append(
                MatchOutcome(
                    baseline_obs_id=None,
                    target_obs_id=t.obs_id,
                    match_status="NEW_OBSERVATION",
                    match_method=algorithm,
                    confidence_score=0.0,
                    spatial_delta=None,
                    size_delta=None,
                    amplitude_delta=None,
                    reason_text="No compatible baseline observation found within tolerance.",
                    is_duplicate_involved=t.is_duplicate_flag,
                    has_missing_data=t.has_missing_data_flag,
                    inconsistent_asset_ref=False,
                    ground_truth_correct=None,
                )
            )

    return outcomes


def evaluate_against_synthetic_ground_truth(
    baseline: list[ObservationRecord],
    target: list[ObservationRecord],
    outcomes: list[MatchOutcome],
) -> SyntheticEvaluationMetrics:
    """Compute Precision, Recall, F1, False Match Rate, and Unmatched Rate on synthetic data."""
    base_uids = {
        b.track_defect_uid for b in baseline if b.track_defect_uid and not b.is_duplicate_flag
    }
    tgt_uids = {
        t.track_defect_uid for t in target if t.track_defect_uid and not t.is_duplicate_flag
    }
    total_gt = len(base_uids & tgt_uids)

    predicted_pairs = [
        o for o in outcomes if o.baseline_obs_id is not None and o.target_obs_id is not None
    ]
    tp = sum(1 for o in predicted_pairs if o.ground_truth_correct is True)
    fp = sum(1 for o in predicted_pairs if o.ground_truth_correct is False)
    fn = max(0, total_gt - tp)

    precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
    recall = round(tp / total_gt, 4) if total_gt > 0 else 0.0
    f1 = round((2 * precision * recall) / (precision + recall), 4) if (precision + recall) else 0.0
    fmr = round(fp / len(predicted_pairs), 4) if predicted_pairs else 0.0

    unmatched = sum(
        1 for o in outcomes if o.match_status in ("NEW_OBSERVATION", "MISSING_FROM_TARGET")
    )
    unmatched_rate = round(unmatched / len(outcomes), 4) if outcomes else 0.0

    return SyntheticEvaluationMetrics(
        precision=precision,
        recall=recall,
        f1_score=f1,
        false_match_rate=fmr,
        unmatched_record_rate=unmatched_rate,
        true_positives=tp,
        false_positives=fp,
        false_negatives=fn,
        total_ground_truth_pairs=total_gt,
    )
