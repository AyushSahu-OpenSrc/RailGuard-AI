"""Pydantic schemas for Phase 08 defect growth trend analysis & change detection."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

GroupingMode = Literal["TRACK_DEFECT_UID", "SPECIMEN_CODE"]


class RunTrendAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dataset_batch_id: str
    division_scope: str | None = Field(default=None, max_length=16)
    grouping_mode: GroupingMode = "TRACK_DEFECT_UID"
    noise_floor: float = Field(default=2.5, gt=0.0, le=25.0)
    significance_alpha: float = Field(default=0.05, gt=0.001, le=0.25)
    change_threshold: float = Field(default=8.0, gt=0.5, le=60.0)


class FlagTrackReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rationale: str = Field(min_length=5, max_length=500)


class TrendPointResponse(BaseModel):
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
    noise_status: str | None


class ChangeEventResponse(BaseModel):
    event_type: str
    run_sequence: int
    obs_code: str
    previous_size: float
    current_size: float
    delta_size: float
    score: float
    message: str


class TrendTrackResultResponse(BaseModel):
    id: str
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
    trend_classification: str
    change_detected: bool
    change_event_count: int
    max_severity_escalated: bool
    points: list[TrendPointResponse]
    change_events: list[ChangeEventResponse]
    explanation_text: str
    flagged_review_id: str | None


class CohortSummaryResponse(BaseModel):
    dimension: str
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


class TransitionMatrixResponse(BaseModel):
    labels: list[str]
    counts: dict[str, dict[str, int]]
    probabilities: dict[str, dict[str, float]]
    total_transitions: int
    escalation_count: int
    deescalation_count: int
    unchanged_count: int


class TrendRunSummaryResponse(BaseModel):
    id: str
    analysis_code: str
    dataset_batch_id: str
    batch_code: str | None = None
    division_scope: str
    grouping_mode: str
    noise_floor: float
    significance_alpha: float
    change_threshold: float
    summary_json: dict[str, Any]
    data_source_type: str
    created_at: datetime


class TrendRunDetailResponse(TrendRunSummaryResponse):
    transition_matrix: TransitionMatrixResponse
    cohorts: list[CohortSummaryResponse]
    tracks: list[TrendTrackResultResponse]
    disclaimer: str
