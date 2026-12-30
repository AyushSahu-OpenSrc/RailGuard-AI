"""Pydantic schemas for Phase 07 successive inspection comparison and human review."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

AlgorithmType = Literal["EXACT_ID", "GREEDY_PROXIMITY", "OPTIMAL_HUNGARIAN"]


class RunComparisonRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    baseline_run_id: str
    target_run_id: str
    algorithm: AlgorithmType = "OPTIMAL_HUNGARIAN"
    chainage_tolerance: float = Field(default=1.5, gt=0.0, le=50.0)
    ambiguity_margin: float = Field(default=0.08, ge=0.0, le=0.5)


class BenchmarkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    baseline_run_id: str
    target_run_id: str
    chainage_tolerance: float = Field(default=1.5, gt=0.0, le=50.0)
    ambiguity_margin: float = Field(default=0.08, ge=0.0, le=0.5)


class ReviewMatchItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["CONFIRMED", "REJECTED"]
    rationale: str = Field(min_length=3, max_length=500)


class ComparisonObsSnapshot(BaseModel):
    id: str
    obs_code: str
    specimen_code: str | None
    chainage_index: float
    zone_label: str
    defect_family: str
    severity_label: str
    size_index: float | None
    amplitude_index: float | None
    is_duplicate_flag: bool
    has_missing_data_flag: bool


class ComparisonItemResponse(BaseModel):
    id: str
    baseline_obs: ComparisonObsSnapshot | None
    target_obs: ComparisonObsSnapshot | None
    match_status: str
    match_method: str
    confidence_score: float
    spatial_delta: float | None
    size_delta: float | None
    amplitude_delta: float | None
    reason_text: str
    is_duplicate_involved: bool
    has_missing_data: bool
    inconsistent_asset_ref: bool
    ground_truth_correct: bool | None
    review_decision: str
    review_rationale: str
    reviewed_at: datetime | None


class ComparisonSummaryResponse(BaseModel):
    id: str
    comparison_code: str
    dataset_batch_id: str
    division_scope: str
    baseline_run_id: str
    target_run_id: str
    baseline_run_code: str | None = None
    target_run_code: str | None = None
    algorithm: str
    chainage_tolerance: float
    ambiguity_margin: float
    summary_json: dict[str, Any]
    evaluation_json: dict[str, Any]
    data_source_type: str
    created_at: datetime


class ComparisonDetailResponse(ComparisonSummaryResponse):
    items: list[ComparisonItemResponse]
    disclaimer: str


class BenchmarkEntry(BaseModel):
    algorithm: AlgorithmType
    matched_count: int
    ambiguous_count: int
    new_count: int
    missing_count: int
    precision: float
    recall: float
    f1_score: float
    false_match_rate: float
    unmatched_record_rate: float
    true_positives: int
    false_positives: int
    false_negatives: int
    total_ground_truth_pairs: int


class BenchmarkResponse(BaseModel):
    baseline_run_code: str
    target_run_code: str
    division_scope: str
    chainage_tolerance: float
    entries: list[BenchmarkEntry]
    provenance_note: str
