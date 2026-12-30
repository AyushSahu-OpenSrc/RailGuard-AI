"""Pydantic schemas for Phase 04 datasets, provenance, quality, and inspection history."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class GenerateSyntheticRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=3, max_length=120)
    random_seed: int = Field(default=202607, ge=0, le=2_147_483_647)
    division_scopes: list[str] = Field(min_length=1, max_length=7)
    experiment_tier: Literal["SMALL", "MEDIUM", "LARGE", "CUSTOM"] = "CUSTOM"
    specimen_count: int = Field(default=8, ge=2, le=60)
    run_count: int = Field(default=4, ge=2, le=15)
    missing_value_count: int = Field(default=2, ge=0, le=40)
    duplicate_record_count: int = Field(default=2, ge=0, le=30)
    noise_scale: float = Field(default=1.0, ge=0.0, le=4.0)
    inconsistency_rate: float = Field(default=0.05, ge=0.0, le=0.4)


class DataQualitySummary(BaseModel):
    total_observations: int
    complete_observations: int
    missing_size_count: int
    missing_amplitude_count: int
    unlinked_specimen_count: int
    duplicate_candidate_count: int
    historical_snapshots_count: int
    completeness_pct: float
    issues_present: bool


class DatasetBatchResponse(BaseModel):
    id: str
    batch_code: str
    name: str
    data_source_type: Literal["synthetic", "authorized"]
    schema_version: str
    generator_version: str
    random_seed: int | None
    division_scopes: list[str]
    parameters_json: dict[str, Any]
    quality_summary_json: dict[str, Any]
    record_count: int
    disclaimer: str
    created_by_user_id: str | None
    created_at: datetime


class SpecimenResponse(BaseModel):
    id: str
    specimen_code: str
    division_scope: str
    specimen_type: str
    corridor_label: str
    chainage_index: float
    rail_side: str
    data_source_type: str
    metadata_json: dict[str, Any]


class InspectionRunResponse(BaseModel):
    id: str
    run_code: str
    division_scope: str
    run_sequence: int
    run_date: datetime
    inspection_mode: str
    operator_label: str
    exposure_index: float | None
    data_source_type: str
    notes: str


class DefectObservationResponse(BaseModel):
    id: str
    obs_code: str
    inspection_run_id: str
    run_code: str | None = None
    run_sequence: int | None = None
    specimen_id: str | None
    specimen_code: str | None = None
    track_defect_uid: str | None
    division_scope: str
    chainage_index: float
    zone_label: str
    defect_family: str
    severity_label: str
    size_index: float | None
    amplitude_index: float | None
    is_duplicate_flag: bool
    has_missing_data_flag: bool
    raw_payload_hash: str
    data_source_type: str


class MaintenanceRecordResponse(BaseModel):
    id: str
    record_code: str
    specimen_id: str
    division_scope: str
    action_type: str
    action_date: datetime
    outcome_notes: str
    data_source_type: str


class SpecimenHistoryResponse(BaseModel):
    specimen: SpecimenResponse
    observations: list[DefectObservationResponse]
    maintenance_records: list[MaintenanceRecordResponse]
    disclaimer: str
