"""Pydantic schemas for Phase 06 secure import, validation, and historical foundation."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ValidateMappingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field_mapping: dict[str, str]


class CommitImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    batch_name: str = Field(min_length=3, max_length=120)
    allow_warnings: bool = True


class ManualObservationEntryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    obs_code: str = Field(min_length=3, max_length=56, pattern=r"^[A-Za-z0-9_-]+$")
    division_scope: str = Field(min_length=2, max_length=12)
    run_code: str = Field(min_length=2, max_length=48)
    run_sequence: int = Field(ge=1, le=999)
    run_date: str = Field(min_length=8, max_length=40)
    specimen_code: str | None = Field(default=None, max_length=48)
    chainage_index: float = Field(ge=0.0, le=100_000.0)
    zone_label: Literal["HEAD", "WEB", "FOOT", "WELD_ZONE"] = "HEAD"
    defect_family: Literal[
        "TRANSVERSE_SIM", "LONGITUDINAL_SIM", "WELD_INCLUSION_SIM", "BOLT_HOLE_SIM"
    ] = "TRANSVERSE_SIM"
    severity_label: Literal["OBS_DEMO", "REM_DEMO", "IMR_DEMO", "UNKNOWN_DEMO"] = "OBS_DEMO"
    size_index: float | None = Field(default=None, ge=0.0, le=1000.0)
    amplitude_index: float | None = Field(default=None, ge=0.0, le=1000.0)
    unit_system: str = Field(default="dimensionless", max_length=24)
    batch_name: str = Field(default="Manual Research Entry Batch", min_length=3, max_length=120)


class ImportRowErrorResponse(BaseModel):
    id: int
    row_number: int
    severity: Literal["ERROR", "WARNING"]
    error_code: str
    field_name: str
    message: str
    raw_excerpt: str


class ImportJobSummaryResponse(BaseModel):
    id: str
    job_code: str
    dataset_batch_id: str | None
    filename: str
    file_format: str
    file_size_bytes: int
    file_sha256: str
    status: str
    division_scope: str
    data_source_type: str
    total_rows: int
    valid_rows: int
    error_rows: int
    warning_rows: int
    duplicate_rows: int
    missing_rows: int
    created_at: datetime
    committed_at: datetime | None


class ImportJobDetailResponse(ImportJobSummaryResponse):
    source_columns_json: list[str]
    field_mapping_json: dict[str, str]
    sample_rows: list[dict[str, Any]]
    validation_report_json: dict[str, Any]
    canonical_fields: list[str]
    errors: list[ImportRowErrorResponse]


class HistoricalComparisonGroup(BaseModel):
    tracking_key: str
    specimen_code: str | None
    division_scope: str
    observation_count: int
    run_sequences: list[int]
    missing_value_count: int
    duplicate_count: int
    timestamp_inversions: int
    readiness_status: Literal[
        "READY_FOR_PHASE_07",
        "NEEDS_QA_REVIEW",
        "MISSING_GAPS",
        "TIMESTAMP_INVERSION",
        "UNLINKED_ASSET",
    ]
    data_source_type: str
    observations_preview: list[dict[str, Any]]
