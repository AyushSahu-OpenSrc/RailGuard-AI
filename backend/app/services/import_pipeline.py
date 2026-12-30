"""Secure CSV/XLSX/JSON USFD import parsing, validation, and atomic commit pipeline."""

import csv
import hashlib
import io
import json
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import openpyxl
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.rbac import KNOWN_DIVISION_CODES
from app.core.security import utc_now
from app.models.assets import RailWeldAsset
from app.models.imports import ImportJob, ImportRowError
from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    HistoricalInspectionRecord,
    InspectionRun,
    ResearchSpecimen,
)
from app.services.synthetic_generator import sanitize_csv_cell

MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # 2 MB cap (Render free-tier RAM safe)
MAX_IMPORT_ROWS = 2000
ALLOWED_FORMATS = frozenset({"csv", "xlsx", "json"})

CANONICAL_FIELDS: tuple[str, ...] = (
    "obs_code",
    "division_scope",
    "run_code",
    "run_sequence",
    "run_date",
    "specimen_code",
    "chainage_index",
    "zone_label",
    "defect_family",
    "severity_label",
    "size_index",
    "amplitude_index",
    "unit_system",
    "data_source_type",
)

_HEADER_ALIASES: dict[str, tuple[str, ...]] = {
    "obs_code": ("obs_code", "observation_id", "obs_id", "id"),
    "division_scope": ("division_scope", "division", "div"),
    "run_code": ("run_code", "inspection_run", "run_id"),
    "run_sequence": ("run_sequence", "run_seq", "sequence", "run_no"),
    "run_date": ("run_date", "inspection_date", "timestamp", "date"),
    "specimen_code": ("specimen_code", "asset_code", "specimen_id", "virtual_specimen"),
    "chainage_index": ("chainage_index", "chainage", "ch_index", "position_index"),
    "zone_label": ("zone_label", "zone", "rail_zone"),
    "defect_family": ("defect_family", "defect_type", "flaw_type"),
    "severity_label": ("severity_label", "severity", "classification", "demo_tag"),
    "size_index": ("size_index", "size_index_dimensionless", "size", "defect_size"),
    "amplitude_index": (
        "amplitude_index",
        "amplitude_index_dimensionless",
        "amplitude",
        "echo_pct",
    ),
    "unit_system": ("unit_system", "units", "unit"),
    "data_source_type": ("data_source_type", "provenance", "source_type"),
}

_VALID_ZONES = frozenset({"HEAD", "WEB", "FOOT", "WELD_ZONE"})
_VALID_FAMILIES = frozenset(
    {"TRANSVERSE_SIM", "LONGITUDINAL_SIM", "WELD_INCLUSION_SIM", "BOLT_HOLE_SIM"}
)
_VALID_SEVERITIES = frozenset({"OBS_DEMO", "REM_DEMO", "IMR_DEMO", "UNKNOWN_DEMO"})
_SENSITIVE_COL_MARKERS = ("gps", "latitude", "longitude", "lat", "lon", "aadhaar", "phone", "ssn")
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


class ImportParseError(ValueError):
    """Raised when an uploaded file fails security or format parsing checks."""


def sanitize_filename(raw_name: str) -> str:
    """Strip directory traversal and unsafe characters from uploaded filenames."""
    base = raw_name.replace("\\", "/").split("/")[-1].strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base)
    return (cleaned[:160] or "upload.csv").lstrip(".")


def detect_file_format(filename: str) -> str:
    """Validate allow-listed file extension."""
    lowered = filename.lower()
    if lowered.endswith(".csv"):
        return "csv"
    if lowered.endswith(".xlsx"):
        return "xlsx"
    if lowered.endswith(".json"):
        return "json"
    raise ImportParseError("Unsupported file type. Allowed formats: .csv, .xlsx, .json.")


def _normalize_cell(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat() if value.tzinfo else value.isoformat()
    if isinstance(value, (int, float, bool)):
        return value
    text = str(value).strip()
    return text if text != "" else None


def parse_upload_bytes(content: bytes, file_format: str) -> tuple[list[str], list[dict[str, Any]]]:
    """Parse CSV, XLSX, or JSON bytes strictly within row and safety limits."""
    if len(content) == 0:
        raise ImportParseError("Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise ImportParseError("File exceeds maximum allowed size of 2 MB.")

    if file_format == "csv":
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ImportParseError("CSV file must be valid UTF-8 text.") from exc
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise ImportParseError("CSV header row is missing.")
        columns = [c.strip() for c in reader.fieldnames if c and c.strip()]
        rows: list[dict[str, Any]] = []
        for idx, raw in enumerate(reader, start=1):
            if idx > MAX_IMPORT_ROWS:
                raise ImportParseError(f"File exceeds maximum row limit of {MAX_IMPORT_ROWS}.")
            rows.append({k.strip(): _normalize_cell(v) for k, v in raw.items() if k and k.strip()})
        return columns, rows

    if file_format == "xlsx":
        try:
            wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        except Exception as exc:
            raise ImportParseError("Invalid or corrupted .xlsx workbook.") from exc
        try:
            sheet = wb.active
            if sheet is None:
                raise ImportParseError("Workbook contains no active worksheet.")
            iterator = sheet.iter_rows(values_only=True)
            header_tuple = next(iterator, None)
            if not header_tuple:
                raise ImportParseError("Excel worksheet header row is missing.")
            columns = [str(c).strip() for c in header_tuple if c is not None and str(c).strip()]
            raw_headers = [str(c).strip() if c is not None else "" for c in header_tuple]
            rows = []
            for idx, tup in enumerate(iterator, start=1):
                if idx > MAX_IMPORT_ROWS:
                    raise ImportParseError(f"File exceeds maximum row limit of {MAX_IMPORT_ROWS}.")
                if all(v is None or str(v).strip() == "" for v in tup):
                    continue
                row_dict: dict[str, Any] = {}
                for col_i, header in enumerate(raw_headers):
                    if not header:
                        continue
                    val = tup[col_i] if col_i < len(tup) else None
                    row_dict[header] = _normalize_cell(val)
                rows.append(row_dict)
            return columns, rows
        finally:
            wb.close()

    if file_format == "json":
        try:
            parsed = json.loads(content.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ImportParseError("JSON file is invalid or not UTF-8 encoded.") from exc
        raw_list = parsed.get("observations") if isinstance(parsed, dict) else parsed
        if not isinstance(raw_list, list) or not all(isinstance(r, dict) for r in raw_list):
            raise ImportParseError(
                "JSON must be an array of objects or an object containing an 'observations' array."
            )
        if len(raw_list) > MAX_IMPORT_ROWS:
            raise ImportParseError(f"File exceeds maximum row limit of {MAX_IMPORT_ROWS}.")
        col_set: list[str] = []
        seen_cols: set[str] = set()
        rows = []
        for item in raw_list:
            norm = {str(k).strip(): _normalize_cell(v) for k, v in item.items() if str(k).strip()}
            for key in norm:
                if key not in seen_cols:
                    seen_cols.add(key)
                    col_set.append(key)
            rows.append(norm)
        return col_set, rows

    raise ImportParseError("Unsupported file format.")


def auto_detect_field_mapping(columns: list[str]) -> dict[str, str]:
    """Map source columns to canonical RailGuard AI schema fields."""
    mapping: dict[str, str] = {}
    lower_map = {c.lower().strip(): c for c in columns}
    for canonical, aliases in _HEADER_ALIASES.items():
        for alias in aliases:
            if alias in lower_map:
                mapping[canonical] = lower_map[alias]
                break
    return mapping


def _parse_iso_dt(value: Any) -> datetime | None:
    if value is None:
        return None
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _to_float(value: Any) -> tuple[bool, float | None]:
    if value is None:
        return True, None
    try:
        return True, float(value)
    except (TypeError, ValueError):
        return False, None


def _to_int(value: Any) -> tuple[bool, int | None]:
    if value is None:
        return True, None
    try:
        f = float(value)
        if not f.is_integer():
            return False, None
        return True, int(f)
    except (TypeError, ValueError):
        return False, None


def validate_import_rows(
    db: Session,
    *,
    raw_rows: list[dict[str, Any]],
    source_columns: list[str],
    field_mapping: dict[str, str],
    allowed_divisions: set[str] | None,
) -> tuple[list[dict[str, Any]], dict[str, Any], list[dict[str, Any]]]:
    """Validate rows without altering or fabricating missing engineering values.

    Returns (issues, summary, normalized_rows).
    """
    issues: list[dict[str, Any]] = []
    normalized_rows: list[dict[str, Any]] = []

    # Check for suspected sensitive columns (GPS/PII) in public demo mode
    for col in source_columns:
        low = col.lower()
        if any(m == low or f"_{m}" in low or f"{m}_" in low for m in _SENSITIVE_COL_MARKERS):
            issues.append(
                {
                    "row_number": 0,
                    "severity": "ERROR",
                    "error_code": "SENSITIVE_DATA_BLOCKED",
                    "field_name": col,
                    "message": (
                        f"Column '{col}' appears to contain sensitive GPS/PII data, "
                        "which is blocked in public research demos."
                    ),
                    "raw_excerpt": col,
                }
            )

    existing_obs_codes = set(db.execute(select(DefectObservation.obs_code)).scalars().all())
    known_specimens = set(db.execute(select(ResearchSpecimen.specimen_code)).scalars().all())
    known_assets = set(db.execute(select(RailWeldAsset.asset_code)).scalars().all())

    seen_obs_in_file: set[str] = set()
    seq_dates: dict[tuple[str, str], datetime] = {}
    error_row_nums: set[int] = set()
    warning_row_nums: set[int] = set()
    dup_count = 0
    missing_count = 0
    unit_seen: set[str] = set()
    max_future = utc_now() + timedelta(days=30)

    def add_issue(row_num: int, severity: str, code: str, field: str, msg: str, raw: Any) -> None:
        issues.append(
            {
                "row_number": row_num,
                "severity": severity,
                "error_code": code,
                "field_name": field,
                "message": msg,
                "raw_excerpt": str(raw)[:200] if raw is not None else "",
            }
        )
        if severity == "ERROR":
            error_row_nums.add(row_num)
        else:
            warning_row_nums.add(row_num)

    def get_mapped(row: dict[str, Any], canonical: str) -> Any:
        src_col = field_mapping.get(canonical)
        return row.get(src_col) if src_col else None

    for idx, raw_row in enumerate(raw_rows, start=1):
        obs_code_raw = get_mapped(raw_row, "obs_code")
        obs_code = str(obs_code_raw).strip() if obs_code_raw is not None else ""
        div_raw = get_mapped(raw_row, "division_scope")
        division = str(div_raw).strip().upper() if div_raw is not None else ""
        run_code_raw = get_mapped(raw_row, "run_code")
        run_code = str(run_code_raw).strip() if run_code_raw is not None else ""
        seq_raw = get_mapped(raw_row, "run_sequence")
        date_raw = get_mapped(raw_row, "run_date")
        spec_raw = get_mapped(raw_row, "specimen_code")
        spec_code = str(spec_raw).strip() if spec_raw is not None else None
        chainage_raw = get_mapped(raw_row, "chainage_index")
        zone_raw = get_mapped(raw_row, "zone_label")
        family_raw = get_mapped(raw_row, "defect_family")
        sev_raw = get_mapped(raw_row, "severity_label")
        size_raw = get_mapped(raw_row, "size_index")
        amp_raw = get_mapped(raw_row, "amplitude_index")
        unit_raw = get_mapped(raw_row, "unit_system")
        prov_raw = get_mapped(raw_row, "data_source_type")

        row_has_missing = False
        row_is_dup = False

        if not obs_code:
            add_issue(
                idx, "ERROR", "MISSING_VALUE", "obs_code", "obs_code is required.", obs_code_raw
            )
        elif obs_code in seen_obs_in_file or obs_code in existing_obs_codes:
            row_is_dup = True
            dup_count += 1
            add_issue(
                idx,
                "WARNING",
                "DUPLICATE_RECORD",
                "obs_code",
                f"Duplicate observation code '{obs_code}' detected.",
                obs_code,
            )
        seen_obs_in_file.add(obs_code)

        if not division or division not in KNOWN_DIVISION_CODES:
            add_issue(
                idx,
                "ERROR",
                "INVALID_VALUE",
                "division_scope",
                f"Division '{division or 'blank'}' is missing or unrecognized.",
                div_raw,
            )
        elif allowed_divisions is not None and division not in allowed_divisions:
            add_issue(
                idx,
                "ERROR",
                "OUT_OF_SCOPE_DIVISION",
                "division_scope",
                f"Caller lacks ABAC scope for division '{division}'.",
                division,
            )

        if not run_code:
            add_issue(
                idx, "ERROR", "MISSING_VALUE", "run_code", "run_code is required.", run_code_raw
            )

        seq_ok, run_seq = _to_int(seq_raw)
        if not seq_ok or run_seq is None or run_seq < 1:
            add_issue(
                idx,
                "ERROR",
                "INVALID_NUMERIC",
                "run_sequence",
                "run_sequence must be a positive integer.",
                seq_raw,
            )
            run_seq = 1

        run_dt = _parse_iso_dt(date_raw)
        if run_dt is None:
            add_issue(
                idx,
                "ERROR",
                "INVALID_TIMESTAMP",
                "run_date",
                "run_date must be a valid ISO-8601 date/timestamp (e.g. 2025-04-15).",
                date_raw,
            )
        elif run_dt > max_future:
            add_issue(
                idx,
                "WARNING",
                "INVALID_TIMESTAMP",
                "run_date",
                "run_date is more than 30 days in the future.",
                date_raw,
            )
        elif spec_code:
            # Check timestamp vs run_sequence monotonicity for the same asset/specimen
            key = (division, spec_code)
            prev_dt = seq_dates.get(key)
            if prev_dt is not None and run_dt < prev_dt:
                add_issue(
                    idx,
                    "WARNING",
                    "INVALID_TIMESTAMP",
                    "run_date",
                    f"Timestamp inversion detected for '{spec_code}' compared to earlier row.",
                    date_raw,
                )
            seq_dates[key] = run_dt

        ch_ok, chainage = _to_float(chainage_raw)
        if not ch_ok or chainage is None:
            add_issue(
                idx,
                "ERROR",
                "INVALID_NUMERIC",
                "chainage_index",
                "chainage_index must be numeric.",
                chainage_raw,
            )
        elif chainage < 0:
            add_issue(
                idx,
                "ERROR",
                "NEGATIVE_VALUE",
                "chainage_index",
                "chainage_index cannot be negative.",
                chainage_raw,
            )

        sz_ok, size_idx = _to_float(size_raw)
        if not sz_ok:
            add_issue(
                idx,
                "ERROR",
                "INVALID_NUMERIC",
                "size_index",
                "size_index must be numeric.",
                size_raw,
            )
        elif size_idx is None:
            row_has_missing = True
            add_issue(
                idx,
                "WARNING",
                "MISSING_VALUE",
                "size_index",
                "size_index is missing (preserved as NULL; never fabricated).",
                size_raw,
            )
        elif size_idx < 0:
            add_issue(
                idx,
                "ERROR",
                "NEGATIVE_VALUE",
                "size_index",
                "size_index cannot be negative.",
                size_raw,
            )

        amp_ok, amp_idx = _to_float(amp_raw)
        if not amp_ok:
            add_issue(
                idx,
                "ERROR",
                "INVALID_NUMERIC",
                "amplitude_index",
                "amplitude_index must be numeric.",
                amp_raw,
            )
        elif amp_idx is None:
            row_has_missing = True
            add_issue(
                idx,
                "WARNING",
                "MISSING_VALUE",
                "amplitude_index",
                "amplitude_index is missing (preserved as NULL; never fabricated).",
                amp_raw,
            )
        elif amp_idx < 0:
            add_issue(
                idx,
                "ERROR",
                "NEGATIVE_VALUE",
                "amplitude_index",
                "amplitude_index cannot be negative.",
                amp_raw,
            )

        if not spec_code:
            row_has_missing = True
            add_issue(
                idx,
                "WARNING",
                "MISSING_VALUE",
                "specimen_code",
                "specimen_code is unlinked/missing.",
                spec_raw,
            )
        elif spec_code not in known_specimens and spec_code not in known_assets:
            add_issue(
                idx,
                "WARNING",
                "UNKNOWN_ASSET",
                "specimen_code",
                f"Identifier '{spec_code}' is not registered; "
                "it will be stored as a virtual reference.",
                spec_code,
            )

        if row_has_missing:
            missing_count += 1

        unit = str(unit_raw).strip().lower() if unit_raw is not None else "dimensionless"
        unit_seen.add(unit)
        if unit not in ("dimensionless", "index", ""):
            add_issue(
                idx,
                "WARNING",
                "UNIT_MISMATCH",
                "unit_system",
                f"Unit '{unit}' differs from expected 'dimensionless' demo indices.",
                unit_raw,
            )

        prov = str(prov_raw).strip().lower() if prov_raw is not None else "synthetic"
        if prov not in ("synthetic", "authorized"):
            add_issue(
                idx,
                "ERROR",
                "INVALID_PROVENANCE",
                "data_source_type",
                f"Invalid data_source_type '{prov}'. Must be 'synthetic' or 'authorized'.",
                prov_raw,
            )
            prov = "synthetic"
        elif prov == "authorized":
            add_issue(
                idx,
                "WARNING",
                "INVALID_PROVENANCE",
                "data_source_type",
                "Authorized datasets require independent validation outside public demo mode.",
                prov_raw,
            )

        zone = str(zone_raw).strip().upper() if zone_raw else "HEAD"
        if zone not in _VALID_ZONES:
            add_issue(
                idx, "WARNING", "INVALID_VALUE", "zone_label", f"Unknown zone '{zone}'.", zone_raw
            )
            zone = "HEAD"

        family = str(family_raw).strip().upper() if family_raw else "TRANSVERSE_SIM"
        if family not in _VALID_FAMILIES:
            add_issue(
                idx,
                "WARNING",
                "INVALID_VALUE",
                "defect_family",
                f"Unknown family '{family}'.",
                family_raw,
            )
            family = "TRANSVERSE_SIM"

        severity = str(sev_raw).strip().upper() if sev_raw else "UNKNOWN_DEMO"
        if severity not in _VALID_SEVERITIES:
            add_issue(
                idx,
                "WARNING",
                "INVALID_VALUE",
                "severity_label",
                f"Unknown demo tag '{severity}'.",
                sev_raw,
            )
            severity = "UNKNOWN_DEMO"

        normalized_rows.append(
            {
                "row_number": idx,
                "obs_code": obs_code,
                "division_scope": division,
                "run_code": run_code,
                "run_sequence": run_seq,
                "run_date": run_dt,
                "specimen_code": spec_code,
                "chainage_index": chainage if chainage is not None else 0.0,
                "zone_label": zone,
                "defect_family": family,
                "severity_label": severity,
                "size_index": size_idx,
                "amplitude_index": amp_idx,
                "is_duplicate_flag": row_is_dup,
                "has_missing_data_flag": row_has_missing,
                "data_source_type": prov,
                "raw_row": raw_row,
            }
        )

    if len(unit_seen) > 1:
        add_issue(
            0,
            "WARNING",
            "UNIT_MISMATCH",
            "unit_system",
            f"Inconsistent units detected across rows: {', '.join(sorted(unit_seen))}.",
            list(unit_seen),
        )

    total = len(raw_rows)
    error_count = len([i for i in issues if i["severity"] == "ERROR"])
    valid_count = max(0, total - len(error_row_nums))
    summary: dict[str, Any] = {
        "total_rows": total,
        "valid_rows": valid_count,
        "error_count": error_count,
        "error_rows": len(error_row_nums),
        "warning_rows": len(warning_row_nums),
        "duplicate_rows": dup_count,
        "missing_rows": missing_count,
        "unit_systems_seen": sorted(unit_seen),
        "can_commit": error_count == 0 and total > 0,
    }
    return issues, summary, normalized_rows


def persist_job_issues(db: Session, job: ImportJob, issues: list[dict[str, Any]]) -> None:
    """Replace stored validation rows for an import job."""
    db.query(ImportRowError).filter(ImportRowError.import_job_id == job.id).delete()
    for item in issues:
        db.add(
            ImportRowError(
                import_job_id=job.id,
                row_number=int(item["row_number"]),
                severity=str(item["severity"]),
                error_code=str(item["error_code"]),
                field_name=str(item["field_name"]),
                message=str(item["message"]),
                raw_excerpt=str(item["raw_excerpt"])[:240],
            )
        )


def commit_import_atomically(
    db: Session,
    *,
    job: ImportJob,
    batch_name: str,
    normalized_rows: list[dict[str, Any]],
    user_id: str | None,
) -> DatasetBatch:
    """Commit validated rows inside a single transaction; roll back everything on failure."""
    try:
        short = uuid.uuid4().hex[:6].upper()
        batch_divs = sorted({r["division_scope"] for r in normalized_rows if r["division_scope"]})
        batch = DatasetBatch(
            batch_code=f"IMP-{short}",
            name=batch_name.strip(),
            data_source_type="synthetic",
            schema_version="1.0.0",
            generator_version=f"import-{job.file_format}",
            random_seed=None,
            division_scopes=batch_divs,
            parameters_json={
                "import_job_code": job.job_code,
                "filename": job.filename,
                "file_sha256": job.file_sha256,
            },
            quality_summary_json={},
            record_count=0,
            disclaimer=SYNTHETIC_DISCLAIMER,
            created_by_user_id=user_id,
        )
        db.add(batch)
        db.flush()

        run_cache: dict[tuple[str, str], InspectionRun] = {}
        spec_cache: dict[str, ResearchSpecimen] = {}
        existing_specs = {
            s.specimen_code: s for s in db.execute(select(ResearchSpecimen)).scalars().all()
        }

        missing_size = 0
        missing_amp = 0
        unlinked = 0
        duplicates = 0
        complete = 0

        for idx, r in enumerate(normalized_rows, start=1):
            div = r["division_scope"]
            run_code = r["run_code"]
            if (div, run_code) not in run_cache:
                unique_run_code = f"{run_code}-{short}"
                run = InspectionRun(
                    run_code=unique_run_code[:48],
                    dataset_batch_id=batch.id,
                    division_scope=div,
                    run_sequence=int(r["run_sequence"]),
                    run_date=r["run_date"],
                    inspection_mode="IMPORTED_FIXTURE",
                    operator_label="IMPORT-PIPELINE",
                    exposure_index=None,
                    data_source_type="synthetic",
                    notes=f"Imported from {job.filename} ({job.job_code}).",
                )
                db.add(run)
                db.flush()
                run_cache[(div, run_code)] = run
            run = run_cache[(div, run_code)]

            specimen_id: str | None = None
            spec_code = r["specimen_code"]
            if spec_code:
                if spec_code in existing_specs:
                    specimen_id = existing_specs[spec_code].id
                elif spec_code in spec_cache:
                    specimen_id = spec_cache[spec_code].id
                else:
                    sp = ResearchSpecimen(
                        specimen_code=spec_code,
                        dataset_batch_id=batch.id,
                        division_scope=div,
                        specimen_type="PLAIN_RAIL_VIRTUAL",
                        corridor_label="IMPORTED-VIRTUAL",
                        chainage_index=float(r["chainage_index"]),
                        rail_side="LH",
                        data_source_type="synthetic",
                        metadata_json={"import_job": job.job_code},
                    )
                    db.add(sp)
                    db.flush()
                    spec_cache[spec_code] = sp
                    specimen_id = sp.id

            obs_code = r["obs_code"]
            if r["is_duplicate_flag"]:
                obs_code = f"{obs_code}-DUP-{short}-{idx}"
                duplicates += 1

            raw_json = json.dumps(r["raw_row"], sort_keys=True, separators=(",", ":"), default=str)
            sha = hashlib.sha256(raw_json.encode("utf-8")).hexdigest()

            obs = DefectObservation(
                obs_code=obs_code[:56],
                dataset_batch_id=batch.id,
                inspection_run_id=run.id,
                specimen_id=specimen_id,
                track_defect_uid=spec_code,
                division_scope=div,
                chainage_index=float(r["chainage_index"]),
                zone_label=r["zone_label"],
                defect_family=r["defect_family"],
                severity_label=r["severity_label"],
                size_index=r["size_index"],
                amplitude_index=r["amplitude_index"],
                is_duplicate_flag=bool(r["is_duplicate_flag"]),
                has_missing_data_flag=bool(r["has_missing_data_flag"]),
                raw_payload_hash=sha,
                data_source_type="synthetic",
            )
            db.add(obs)
            db.add(
                HistoricalInspectionRecord(
                    dataset_batch_id=batch.id,
                    inspection_run_id=run.id,
                    source_obs_code=r["obs_code"][:56],
                    snapshot_json=r["raw_row"],
                    payload_sha256=sha,
                    is_duplicate_candidate=bool(r["is_duplicate_flag"]),
                    data_source_type="synthetic",
                )
            )
            if r["size_index"] is None:
                missing_size += 1
            if r["amplitude_index"] is None:
                missing_amp += 1
            if specimen_id is None:
                unlinked += 1
            if not r["has_missing_data_flag"] and not r["is_duplicate_flag"]:
                complete += 1

        total = len(normalized_rows)
        batch.record_count = total
        batch.quality_summary_json = {
            "total_observations": total,
            "complete_observations": complete,
            "missing_size_count": missing_size,
            "missing_amplitude_count": missing_amp,
            "unlinked_specimen_count": unlinked,
            "duplicate_candidate_count": duplicates,
            "historical_snapshots_count": total,
            "completeness_pct": round((complete / total) * 100.0, 2) if total else 0.0,
            "issues_present": (missing_size + missing_amp + unlinked + duplicates) > 0,
        }
        job.dataset_batch_id = batch.id
        job.status = "COMMITTED"
        job.committed_at = utc_now()
        db.commit()
        db.refresh(batch)
        return batch
    except (SQLAlchemyError, ValueError) as exc:
        db.rollback()
        job_row = db.execute(select(ImportJob).where(ImportJob.id == job.id)).scalar_one_or_none()
        if job_row is not None:
            job_row.status = "FAILED_ROLLED_BACK"
            db.commit()
        raise ImportParseError(
            f"Atomic import failed and was rolled back: {type(exc).__name__}"
        ) from exc


def render_error_report_csv(errors: list[ImportRowError]) -> str:
    """Render formula-injection-safe CSV of validation errors and warnings."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["row_number", "severity", "error_code", "field_name", "message", "raw_excerpt"]
    )
    for e in errors:
        writer.writerow(
            [
                sanitize_csv_cell(e.row_number),
                sanitize_csv_cell(e.severity),
                sanitize_csv_cell(e.error_code),
                sanitize_csv_cell(e.field_name),
                sanitize_csv_cell(e.message),
                sanitize_csv_cell(e.raw_excerpt),
            ]
        )
    return buf.getvalue()
