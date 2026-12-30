"""Reproducible, provenance-tagged synthetic USFD research dataset generator.

IMPORTANT:
- Every record is explicitly marked `data_source_type = "synthetic"`.
- Uses virtual specimen identifiers (e.g. `VR-...`) and dimensionless demo indices
  (`size_index`, `amplitude_index`, `exposure_index`) — NEVER real railway measurements.
- Demo severity labels (`OBS_DEMO`, `REM_DEMO`, `IMR_DEMO`) are illustrative research tags,
  NOT validated or statutory railway safety thresholds.
"""

import csv
import hashlib
import io
import json
import random
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.models.research import (
    SYNTHETIC_DISCLAIMER,
    DatasetBatch,
    DefectObservation,
    HistoricalInspectionRecord,
    InspectionRun,
    MaintenanceRecord,
    ResearchSpecimen,
)

GENERATOR_VERSION = "0.5.0"
SCHEMA_VERSION = "1.1.0"

_SPECIMEN_TYPES = ("PLAIN_RAIL_VIRTUAL", "AT_WELD_VIRTUAL", "FB_WELD_VIRTUAL")
_ZONES = ("HEAD", "WEB", "FOOT", "WELD_ZONE")
_PATTERN_PROFILES = (
    "LINEAR_STEADY",
    "ACCELERATING_QUADRATIC",
    "STEP_JUMP",
    "PLATEAU_STABLE",
    "NOISY_VOLATILE",
)
_DEFECT_FAMILIES = (
    "TRANSVERSE_SIM",
    "LONGITUDINAL_SIM",
    "WELD_INCLUSION_SIM",
    "BOLT_HOLE_SIM",
)
_MODES = ("SIM_HAND_CART", "SIM_VEHICLE")
_CORRIDORS = ("VIRTUAL-ALPHA", "VIRTUAL-BETA", "VIRTUAL-GAMMA")


def _payload_sha256(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _demo_severity(size_index: float | None) -> str:
    """Illustrative dimensionless demo classification (NOT a railway standard)."""
    if size_index is None:
        return "UNKNOWN_DEMO"
    if size_index >= 70.0:
        return "IMR_DEMO"
    if size_index >= 40.0:
        return "REM_DEMO"
    return "OBS_DEMO"


def sanitize_csv_cell(value: Any) -> str:
    """Neutralize spreadsheet formula injection on exported CSV cells."""
    if value is None:
        return ""
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def generate_synthetic_batch(
    db: Session,
    *,
    name: str,
    random_seed: int,
    division_scopes: list[str],
    specimen_count: int,
    run_count: int,
    missing_value_count: int,
    duplicate_record_count: int,
    created_by_user_id: str | None,
    experiment_tier: str = "CUSTOM",
    noise_scale: float = 1.0,
    inconsistency_rate: float = 0.05,
) -> DatasetBatch:
    """Create a deterministic synthetic USFD batch with diverse growth patterns & QA issues."""
    rng = random.Random(random_seed)  # noqa: S311 - non-crypto seeded research fixture generator
    short_tag = uuid.uuid4().hex[:6].upper()
    batch_code = f"SYN-{random_seed}-{short_tag}"
    normalized_divs = sorted({d.strip().upper() for d in division_scopes if d.strip()})
    pattern_counts: dict[str, int] = {p: 0 for p in _PATTERN_PROFILES}
    inconsistent_zone_count = 0

    batch = DatasetBatch(
        batch_code=batch_code,
        name=name.strip(),
        data_source_type="synthetic",
        schema_version=SCHEMA_VERSION,
        generator_version=GENERATOR_VERSION,
        random_seed=random_seed,
        division_scopes=normalized_divs,
        parameters_json={
            "experiment_tier": experiment_tier,
            "specimen_count": specimen_count,
            "run_count": run_count,
            "missing_value_count": missing_value_count,
            "duplicate_record_count": duplicate_record_count,
            "noise_scale": round(noise_scale, 3),
            "inconsistency_rate": round(inconsistency_rate, 3),
            "units": "dimensionless_demo_indices_only",
        },
        quality_summary_json={},
        record_count=0,
        disclaimer=SYNTHETIC_DISCLAIMER,
        created_by_user_id=created_by_user_id,
    )
    db.add(batch)
    db.flush()

    base_date = datetime(2025, 1, 15, 8, 0, tzinfo=UTC)

    # 1. Virtual research specimens with diverse fictional observation patterns
    specimens: list[ResearchSpecimen] = []
    specimen_patterns: dict[str, str] = {}
    for idx in range(specimen_count):
        div = normalized_divs[idx % len(normalized_divs)]
        sp_type = _SPECIMEN_TYPES[idx % len(_SPECIMEN_TYPES)]
        pattern = _PATTERN_PROFILES[idx % len(_PATTERN_PROFILES)]
        pattern_counts[pattern] += 1
        chainage_base = round(100.0 + idx * 12.5 + rng.uniform(-1.2, 1.2), 3)
        specimen = ResearchSpecimen(
            specimen_code=f"VR-{short_tag}-{div}-{idx + 1:03d}",
            dataset_batch_id=batch.id,
            division_scope=div,
            specimen_type=sp_type,
            corridor_label=rng.choice(_CORRIDORS),
            chainage_index=chainage_base,
            rail_side="LH" if idx % 2 == 0 else "RH",
            data_source_type="synthetic",
            metadata_json={
                "virtual": True,
                "synthetic_seed": random_seed,
                "pattern_profile": pattern,
                "experiment_tier": experiment_tier,
                "note": "Fictional specimen for software/research testing only.",
            },
        )
        specimen_patterns[specimen.specimen_code] = pattern
        specimens.append(specimen)
        db.add(specimen)
    db.flush()

    # 2. Successive inspection runs per division
    runs_by_div: dict[str, list[InspectionRun]] = {}
    for div in normalized_divs:
        runs_by_div[div] = []
        exposure = 0.0
        for seq in range(1, run_count + 1):
            exposure = round(exposure + rng.uniform(12.0, 22.0), 2)
            run = InspectionRun(
                run_code=f"RUN-{short_tag}-{div}-{seq:02d}",
                dataset_batch_id=batch.id,
                division_scope=div,
                run_sequence=seq,
                run_date=base_date + timedelta(days=(seq - 1) * 90),
                inspection_mode=rng.choice(_MODES),
                operator_label=f"SIM-OP-{(seq % 3) + 1}",
                exposure_index=exposure,
                data_source_type="synthetic",
                notes="Synthetic longitudinal inspection cycle (dimensionless exposure index).",
            )
            runs_by_div[div].append(run)
            db.add(run)
    db.flush()

    # 3. Generate longitudinal defect observations + immutable raw snapshots
    observations: list[DefectObservation] = []
    snapshots: list[HistoricalInspectionRecord] = []

    for sp_idx, specimen in enumerate(specimens):
        pattern = specimen_patterns[specimen.specimen_code]
        initial_size = round(rng.uniform(12.0, 34.0), 2)
        growth_per_run = round(rng.uniform(3.2, 9.8), 2)
        zone = "WELD_ZONE" if "WELD" in specimen.specimen_type else rng.choice(_ZONES[:3])
        family = (
            "WELD_INCLUSION_SIM"
            if "WELD" in specimen.specimen_type
            else rng.choice(_DEFECT_FAMILIES)
        )
        defect_uid = f"TD-{short_tag}-{sp_idx + 1:03d}"
        jump_seq = max(2, run_count // 2 + 1)

        for run in runs_by_div[specimen.division_scope]:
            t = float(run.run_sequence - 1)
            base_noise = rng.uniform(-1.8, 2.2) * noise_scale
            if pattern == "LINEAR_STEADY":
                raw_size = initial_size + t * growth_per_run + base_noise
            elif pattern == "ACCELERATING_QUADRATIC":
                raw_size = initial_size + t * (growth_per_run * 0.6) + (t * t) * 1.65 + base_noise
            elif pattern == "STEP_JUMP":
                jump = rng.uniform(12.0, 20.0) if run.run_sequence >= jump_seq else 0.0
                raw_size = initial_size + t * (growth_per_run * 0.55) + jump + base_noise
            elif pattern == "PLATEAU_STABLE":
                raw_size = initial_size + t * 0.45 + rng.uniform(-1.5, 1.5) * noise_scale
            else:  # NOISY_VOLATILE
                raw_size = (
                    initial_size + t * (growth_per_run * 0.8) + rng.uniform(-5.8, 6.2) * noise_scale
                )

            inconsistent_zone = run.run_sequence > 1 and rng.random() < inconsistency_rate
            obs_zone = zone
            if inconsistent_zone:
                alt_zones = [z for z in _ZONES if z != zone]
                obs_zone = rng.choice(alt_zones)
                inconsistent_zone_count += 1

            drift_scale = 0.35 + (1.1 if inconsistent_zone else 0.0)
            drift = rng.uniform(-drift_scale, drift_scale)
            size_val = round(max(1.0, min(98.0, raw_size)), 2)
            amp_val = round(
                max(5.0, min(99.0, 20.0 + size_val * 0.72 + rng.uniform(-4.0, 4.0) * noise_scale)),
                2,
            )
            chainage_obs = round(specimen.chainage_index + drift, 3)
            obs_code = f"OBS-{short_tag}-{sp_idx + 1:03d}-R{run.run_sequence:02d}"

            snap_payload: dict[str, Any] = {
                "obs_code": obs_code,
                "specimen_code": specimen.specimen_code,
                "run_code": run.run_code,
                "pattern_profile": pattern,
                "chainage_index": chainage_obs,
                "zone_label": obs_zone,
                "simulated_zone_inconsistency": inconsistent_zone,
                "defect_family": family,
                "size_index": size_val,
                "amplitude_index": amp_val,
                "data_source_type": "synthetic",
                "seed": random_seed,
            }
            payload_hash = _payload_sha256(snap_payload)

            obs = DefectObservation(
                obs_code=obs_code,
                dataset_batch_id=batch.id,
                inspection_run_id=run.id,
                specimen_id=specimen.id,
                track_defect_uid=defect_uid,
                division_scope=specimen.division_scope,
                chainage_index=chainage_obs,
                zone_label=obs_zone,
                defect_family=family,
                severity_label=_demo_severity(size_val),
                size_index=size_val,
                amplitude_index=amp_val,
                is_duplicate_flag=False,
                has_missing_data_flag=False,
                raw_payload_hash=payload_hash,
                data_source_type="synthetic",
            )
            observations.append(obs)
            db.add(obs)

            snap = HistoricalInspectionRecord(
                dataset_batch_id=batch.id,
                inspection_run_id=run.id,
                source_obs_code=obs_code,
                snapshot_json=snap_payload,
                payload_sha256=payload_hash,
                is_duplicate_candidate=False,
                data_source_type="synthetic",
            )
            snapshots.append(snap)
            db.add(snap)

        # Synthetic maintenance history note per specimen
        maint_action = (
            "SIM_OBSERVE" if initial_size + growth_per_run * run_count < 70 else "SIM_CLAMP_PROTECT"
        )
        db.add(
            MaintenanceRecord(
                record_code=f"MNT-{short_tag}-{sp_idx + 1:03d}",
                dataset_batch_id=batch.id,
                specimen_id=specimen.id,
                division_scope=specimen.division_scope,
                action_type=maint_action,
                action_date=base_date + timedelta(days=run_count * 75),
                outcome_notes=(
                    "Synthetic illustrative maintenance history entry (no real field work)."
                ),
                data_source_type="synthetic",
            )
        )

    db.flush()

    # 4. Controlled missing-data examples
    missing_targets = min(missing_value_count, len(observations))
    missing_indices = (
        sorted(rng.sample(range(len(observations)), missing_targets)) if missing_targets else []
    )
    for k, obs_idx in enumerate(missing_indices):
        obs = observations[obs_idx]
        if k % 3 == 0:
            obs.size_index = None
            obs.severity_label = "UNKNOWN_DEMO"
        elif k % 3 == 1:
            obs.amplitude_index = None
        else:
            obs.specimen_id = None
        obs.has_missing_data_flag = True

    # 5. Controlled duplicate-candidate examples
    dup_targets = min(duplicate_record_count, len(observations))
    dup_indices = sorted(rng.sample(range(len(observations)), dup_targets)) if dup_targets else []
    for dup_i, src_idx in enumerate(dup_indices, start=1):
        src = observations[src_idx]
        dup_code = f"{src.obs_code}-DUP{dup_i}"
        dup_payload: dict[str, Any] = {
            "obs_code": dup_code,
            "duplicate_of": src.obs_code,
            "chainage_index": src.chainage_index,
            "size_index": src.size_index,
            "amplitude_index": src.amplitude_index,
            "data_source_type": "synthetic",
        }
        dup_hash = _payload_sha256(dup_payload)
        dup_obs = DefectObservation(
            obs_code=dup_code,
            dataset_batch_id=batch.id,
            inspection_run_id=src.inspection_run_id,
            specimen_id=src.specimen_id,
            track_defect_uid=src.track_defect_uid,
            division_scope=src.division_scope,
            chainage_index=src.chainage_index,
            zone_label=src.zone_label,
            defect_family=src.defect_family,
            severity_label=src.severity_label,
            size_index=src.size_index,
            amplitude_index=src.amplitude_index,
            is_duplicate_flag=True,
            has_missing_data_flag=src.has_missing_data_flag,
            raw_payload_hash=dup_hash,
            data_source_type="synthetic",
        )
        observations.append(dup_obs)
        db.add(dup_obs)
        snap_dup = HistoricalInspectionRecord(
            dataset_batch_id=batch.id,
            inspection_run_id=src.inspection_run_id,
            source_obs_code=dup_code,
            snapshot_json=dup_payload,
            payload_sha256=dup_hash,
            is_duplicate_candidate=True,
            data_source_type="synthetic",
        )
        snapshots.append(snap_dup)
        db.add(snap_dup)

    db.flush()

    # 6. Compute & persist data quality summary
    total_obs = len(observations)
    missing_size = sum(1 for o in observations if o.size_index is None)
    missing_amp = sum(1 for o in observations if o.amplitude_index is None)
    unlinked = sum(1 for o in observations if o.specimen_id is None)
    duplicates = sum(1 for o in observations if o.is_duplicate_flag)
    complete = sum(
        1 for o in observations if not o.has_missing_data_flag and not o.is_duplicate_flag
    )
    completeness_pct = round((complete / total_obs) * 100.0, 2) if total_obs else 0.0

    batch.record_count = total_obs
    batch.parameters_json = {
        **(batch.parameters_json or {}),
        "pattern_counts": pattern_counts,
        "simulated_zone_inconsistencies": inconsistent_zone_count,
    }
    batch.quality_summary_json = {
        "total_observations": total_obs,
        "complete_observations": complete,
        "missing_size_count": missing_size,
        "missing_amplitude_count": missing_amp,
        "unlinked_specimen_count": unlinked,
        "duplicate_candidate_count": duplicates,
        "simulated_zone_inconsistencies": inconsistent_zone_count,
        "historical_snapshots_count": len(snapshots),
        "completeness_pct": completeness_pct,
        "issues_present": (missing_size + missing_amp + unlinked + duplicates) > 0,
    }
    db.flush()
    return batch


def render_observations_csv(
    batch: DatasetBatch,
    observations: list[DefectObservation],
    specimen_codes: dict[str, str],
    run_codes: dict[str, str],
) -> str:
    """Render formula-injection-safe CSV export with explicit synthetic provenance."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "obs_code",
            "batch_code",
            "data_source_type",
            "random_seed",
            "division_scope",
            "run_code",
            "specimen_code",
            "track_defect_uid",
            "chainage_index",
            "zone_label",
            "defect_family",
            "severity_label",
            "size_index_dimensionless",
            "amplitude_index_dimensionless",
            "has_missing_data_flag",
            "is_duplicate_flag",
            "disclaimer",
        ]
    )
    for obs in observations:
        writer.writerow(
            [
                sanitize_csv_cell(obs.obs_code),
                sanitize_csv_cell(batch.batch_code),
                sanitize_csv_cell(obs.data_source_type),
                sanitize_csv_cell(batch.random_seed),
                sanitize_csv_cell(obs.division_scope),
                sanitize_csv_cell(run_codes.get(obs.inspection_run_id, "")),
                sanitize_csv_cell(specimen_codes.get(obs.specimen_id or "", "")),
                sanitize_csv_cell(obs.track_defect_uid or ""),
                sanitize_csv_cell(obs.chainage_index),
                sanitize_csv_cell(obs.zone_label),
                sanitize_csv_cell(obs.defect_family),
                sanitize_csv_cell(obs.severity_label),
                sanitize_csv_cell(obs.size_index),
                sanitize_csv_cell(obs.amplitude_index),
                sanitize_csv_cell(obs.has_missing_data_flag),
                sanitize_csv_cell(obs.is_duplicate_flag),
                sanitize_csv_cell(batch.disclaimer),
            ]
        )
    return buffer.getvalue()
