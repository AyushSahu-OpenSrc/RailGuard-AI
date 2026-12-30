# RailGuard AI — Real USFD Data Integration Roadmap

## Phase A — Governance & Data Authorization
- Execute NDA and data-classification agreement for authorized railway division USFD inspection logs.
- Isolate sensitive operational coordinates behind ABAC division scopes and keep public demos strictly synthetic.

## Phase B — Schema Mapping & Unit Calibration
- Map vendor USFD CSV/Excel exports into `railguard_ml` ingestion schemas via field-mapping validation.
- Replace dimensionless synthetic indices with calibrated physical units (flaw length/depth, probe angle, dB gain, chainage) and real Gross Million Tonnes (GMT) exposure records.

## Phase C — Independent Engineering Validation
- Benchmark asset-grouped and chronological holdout models against verified tear-down / metallurgical observations.
- Engage qualified railway/RDSO engineers to review failure modes, uncertainty calibration, and intervention thresholds.
- Maintain human-in-the-loop review and zero autonomous infrastructure control at all stages.
