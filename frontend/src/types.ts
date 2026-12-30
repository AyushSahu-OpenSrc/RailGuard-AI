export type Role = "viewer" | "analyst" | "engineer_reviewer" | "security_admin";

export interface ApiMeta {
  app_name: string;
  version: string;
  phase: string;
  problem_statement: string;
  data_source_mode: "synthetic" | "authorized";
  advisory_only: boolean;
  autonomous_control_enabled: boolean;
  ai_provider: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  permissions: string[];
  division_scopes: string[];
  clearance_level: number;
  is_active: boolean;
  mfa_enabled: boolean;
  recovery_codes_remaining: number;
  created_at: string;
}

export interface AuthSessionResponse {
  mfa_required: boolean;
  mfa_challenge_token: string | null;
  csrf_token: string | null;
  user: UserProfile | null;
  message: string;
}

export interface MfaSetupResponse {
  secret: string;
  provisioning_uri: string;
  qr_svg_data_uri: string;
}

export interface MfaConfirmResponse {
  mfa_enabled: boolean;
  recovery_codes: string[];
  message: string;
}

export interface SessionItem {
  id: string;
  family_id: string;
  user_agent: string;
  ip_address: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface ScopeCheckResponse {
  allowed: boolean;
  reason: string;
  evaluated_role: string;
  evaluated_division: string;
  required_permission: string;
  required_clearance: number;
  user_clearance: number;
  user_scopes: string[];
}

export interface AuditEvent {
  id: number;
  event_uid: string;
  actor_user_id: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  decision: "ALLOW" | "DENY" | "INFO";
  detail_json: string;
  ip_address: string;
  request_id: string;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface AuditVerifyResponse {
  valid: boolean;
  total_events: number;
  broken_at_event_id: number | null;
  reason: string | null;
  head_hash: string;
}

export type AppView =
  | "overview"
  | "hierarchy"
  | "assets"
  | "imports"
  | "comparisons"
  | "trends"
  | "predictions"
  | "digital_twin"
  | "agents"
  | "evidence"
  | "simulator"
  | "reports"
  | "help_demo"
  | "datasets"
  | "history"
  | "account"
  | "admin_users"
  | "admin_audit";

export interface ModelEvalMetric {
  model_name: string;
  algorithm_family: string;
  val_mae: number;
  val_rmse: number;
  val_r2: number;
  test_mae: number;
  test_rmse: number;
  test_r2: number;
  test_mape_pct: number;
  vs_baseline_rmse_pct: number;
  interval_half_width_90: number;
  coverage_90_pct: number;
  explainability: Record<string, number>;
  val_rmse_std?: number;
  test_rmse_std?: number;
  test_mae_std?: number;
  test_r2_std?: number;
  coverage_90_std?: number;
  n_repeats?: number;
}

export interface SplitSummaryItem {
  repeat_index: number;
  split_seed: number;
  train_pairs: number;
  val_pairs: number;
  test_pairs: number;
  val_winner: string;
  test_leader: string;
  model_val_rmse: Record<string, number>;
  model_test_rmse: Record<string, number>;
}

export interface TrackForecastItem {
  track_key: string;
  specimen_id: string | null;
  specimen_code: string | null;
  division_scope: string;
  last_run_sequence: number;
  last_size_index: number;
  horizon_runs: number;
  predicted_size_index: number;
  interval_lower_90: number;
  interval_upper_90: number;
  holt_smoothing_forecast: number | null;
  best_model_name: string;
  insufficient_history: boolean;
  note: string;
}

export interface ModelVersionItem {
  id: string;
  model_code: string;
  algorithm_name: string;
  version_tag: string;
  training_batch_id: string | null;
  data_source_type: string;
  validated_for_field_use: boolean;
  metrics_json: {
    status: string;
    random_seed: number;
    horizon_runs: number;
    repeated_splits?: number;
    selection_protocol?: string;
    test_leader_name?: string | null;
    val_vs_test_winner_match?: boolean;
    total_step_pairs: number;
    train_pairs: number;
    val_pairs: number;
    test_pairs: number;
    unique_tracks: number;
    excluded_duplicates: number;
    excluded_missing: number;
    xgboost_available: boolean;
    xgboost_note: string;
    best_model_name: string | null;
    batch_code?: string;
    division_scope?: string;
    models: ModelEvalMetric[];
    split_summaries?: SplitSummaryItem[];
    forecasts_preview: TrackForecastItem[];
  };
  disclaimer: string;
  created_at: string;
}

export interface TwinTimelinePoint {
  run_sequence: number;
  run_code: string;
  obs_code: string;
  zone_label: string;
  defect_family: string;
  severity_label: string;
  size_index: number;
  amplitude_index: number | null;
  exposure_index: number | null;
}

export interface TwinSpecimenItem {
  id: string;
  specimen_code: string;
  specimen_type: string;
  division_scope: string;
  corridor_label: string;
  chainage_index: number;
  rail_side: string;
  data_source_type: string;
  timeline: TwinTimelinePoint[];
  forecast: {
    horizon_runs: number;
    predicted_size_index: number;
    interval_lower_90: number | null;
    interval_upper_90: number | null;
  } | null;
}

export interface AgentStepItem {
  step_order: number;
  agent_name: string;
  tool_scope: string;
  status: string;
  output_summary: string;
  output_json: Record<string, unknown>;
  executed_at: string;
}

export interface AgentWorkflowItem {
  id: string;
  workflow_code: string;
  dataset_batch_id: string;
  division_scope: string;
  provider_mode: string;
  llm_used?: boolean;
  external_api_calls?: number;
  objective: string;
  approval_status: string;
  summary_markdown: string;
  citations_json: { type: string; code: string; source?: string }[];
  data_source_type: string;
  review_rationale: string;
  reviewed_at: string | null;
  created_at: string;
  steps: AgentStepItem[];
  disclaimer: string;
}

export interface ReportCatalogItem {
  id: string;
  report_type: "provenance" | "comparison" | "trend" | "model";
  code: string;
  title: string;
  division_scope: string;
  data_source_type: string;
  validation_status: string;
  summary: string;
  created_at: string;
}

export interface HumanReviewItem {
  id: string;
  specimen_id: string;
  specimen_code: string | null;
  division_scope: string;
  review_status: string;
  rationale: string;
  reviewed_at: string;
  certification_note: string;
}

export interface NetworkSpecimenNode {
  id: string;
  batch_id: string;
  batch_code: string;
  specimen_code: string;
  specimen_type: string;
  division_scope: string;
  corridor_label: string;
  chainage_index: number;
  pattern_profile: string;
  latest_size_index: number | null;
  latest_severity: string;
}

export interface DashboardSummary {
  metrics: {
    dataset_batches: number;
    virtual_specimens: number;
    inspection_runs: number;
    observations: number;
    missing_observations: number;
    duplicate_observations: number;
    assets: number;
    comparisons: number;
    trend_runs: number;
    model_versions: number;
    agent_workflows: number;
    pending_reviews: number;
  };
  completeness_pct: number;
  latest_model: {
    model_code: string;
    algorithm_name: string;
    status: string | null;
    test_rmse: number | null;
    test_r2: number | null;
    validated_for_field_use: boolean;
  } | null;
  latest_trend: {
    analysis_code: string;
    total_tracks: number;
    accelerating_tracks: number;
    steady_growth_tracks: number;
    total_change_events: number;
  } | null;
  growth_series?: {
    run_sequence: number;
    run_label: string;
    avg_size: number;
    max_size: number;
    obs_count: number;
  }[];
  model_comparison?: {
    model_name: string;
    val_rmse: number;
    test_rmse: number;
    test_r2: number | null;
  }[];
  trend_breakdown?: {
    label: string;
    count: number;
    color: string;
  }[];
  workflow_readiness?: {
    imported: boolean;
    inspected: boolean;
    matched: boolean;
    trends: boolean;
    forecasted: boolean;
    twin_ready: boolean;
    agents_run: boolean;
    reports_ready: boolean;
  };
  network_specimens?: NetworkSpecimenNode[];
  recent_activity: {
    id: number;
    action: string;
    decision: string;
    actor_email: string;
    created_at: string;
  }[];
  data_source_type: string;
  advisory_only: boolean;
  limitations: string[];
}

export type TrendClassification =
  | "ACCELERATING_GROWTH"
  | "STEADY_GROWTH"
  | "POSSIBLE_GROWTH_NOISY"
  | "STABLE_WITHIN_NOISE"
  | "DECREASING_OR_ARTIFACT"
  | "VOLATILE_OR_ANOMALOUS"
  | "INSUFFICIENT_DATA";

export interface TrendPoint {
  obs_id: string;
  obs_code: string;
  run_sequence: number;
  run_date_iso: string;
  exposure_index: number | null;
  size_index: number;
  amplitude_index: number | null;
  severity_label: string;
  fitted_size: number | null;
  envelope_upper: number | null;
  envelope_lower: number | null;
  delta_size: number | null;
  delta_size_per_run: number | null;
  delta_size_per_90d: number | null;
  delta_size_per_exposure: number | null;
  delta_amplitude_per_run: number | null;
  noise_status: string | null;
}

export interface ChangeEventItem {
  event_type: string;
  run_sequence: number;
  obs_code: string;
  previous_size: number;
  current_size: number;
  delta_size: number;
  score: number;
  message: string;
}

export interface TrendTrackResult {
  id: string;
  track_key: string;
  specimen_id: string | null;
  specimen_code: string | null;
  latest_obs_id: string | null;
  specimen_type: string;
  division_scope: string;
  zone_label: string;
  defect_family: string;
  usable_points: number;
  excluded_duplicates: number;
  excluded_missing: number;
  latest_size_index: number | null;
  latest_severity: string;
  total_size_change: number | null;
  ols_slope_per_run: number | null;
  ols_intercept: number | null;
  ols_r_squared: number | null;
  theil_sen_slope_per_run: number | null;
  slope_per_exposure: number | null;
  slope_per_90d: number | null;
  residual_std: number | null;
  mk_s_stat: number | null;
  mk_z_score: number | null;
  mk_p_value: number | null;
  trend_classification: TrendClassification;
  change_detected: boolean;
  change_event_count: number;
  max_severity_escalated: boolean;
  points: TrendPoint[];
  change_events: ChangeEventItem[];
  explanation_text: string;
  flagged_review_id: string | null;
}

export interface CohortSummaryItem {
  dimension: "defect_family" | "zone_label" | "specimen_type";
  cohort_value: string;
  track_count: number;
  usable_track_count: number;
  insufficient_data_count: number;
  growing_count: number;
  accelerating_count: number;
  noisy_or_artifact_count: number;
  change_event_tracks: number;
  escalated_tracks: number;
  mean_theil_sen_slope: number | null;
  median_theil_sen_slope: number | null;
}

export interface TransitionMatrixData {
  labels: string[];
  counts: Record<string, Record<string, number>>;
  probabilities: Record<string, Record<string, number>>;
  total_transitions: number;
  escalation_count: number;
  deescalation_count: number;
  unchanged_count: number;
}

export interface TrendRunSummary {
  id: string;
  analysis_code: string;
  dataset_batch_id: string;
  batch_code: string | null;
  division_scope: string;
  grouping_mode: "TRACK_DEFECT_UID" | "SPECIMEN_CODE";
  noise_floor: number;
  significance_alpha: number;
  change_threshold: number;
  summary_json: Record<string, number | string | null>;
  data_source_type: string;
  created_at: string;
}

export interface TrendRunDetail extends TrendRunSummary {
  transition_matrix: TransitionMatrixData;
  cohorts: CohortSummaryItem[];
  tracks: TrendTrackResult[];
  disclaimer: string;
}

export type MatchAlgorithm = "EXACT_ID" | "GREEDY_PROXIMITY" | "OPTIMAL_HUNGARIAN";

export interface ComparisonObsSnapshot {
  id: string;
  obs_code: string;
  specimen_code: string | null;
  chainage_index: number;
  zone_label: string;
  defect_family: string;
  severity_label: string;
  size_index: number | null;
  amplitude_index: number | null;
  is_duplicate_flag: boolean;
  has_missing_data_flag: boolean;
}

export interface ComparisonItem {
  id: string;
  baseline_obs: ComparisonObsSnapshot | null;
  target_obs: ComparisonObsSnapshot | null;
  match_status: string;
  match_method: string;
  confidence_score: number;
  spatial_delta: number | null;
  size_delta: number | null;
  amplitude_delta: number | null;
  reason_text: string;
  is_duplicate_involved: boolean;
  has_missing_data: boolean;
  inconsistent_asset_ref: boolean;
  ground_truth_correct: boolean | null;
  review_decision: string;
  review_rationale: string;
  reviewed_at: string | null;
}

export interface ComparisonSummary {
  id: string;
  comparison_code: string;
  dataset_batch_id: string;
  division_scope: string;
  baseline_run_id: string;
  target_run_id: string;
  baseline_run_code: string | null;
  target_run_code: string | null;
  algorithm: MatchAlgorithm;
  chainage_tolerance: number;
  ambiguity_margin: number;
  summary_json: Record<string, number>;
  evaluation_json: Record<string, number | string>;
  data_source_type: string;
  created_at: string;
}

export interface ComparisonDetail extends ComparisonSummary {
  items: ComparisonItem[];
  disclaimer: string;
}

export interface BenchmarkEntry {
  algorithm: MatchAlgorithm;
  matched_count: number;
  ambiguous_count: number;
  new_count: number;
  missing_count: number;
  precision: number;
  recall: number;
  f1_score: number;
  false_match_rate: number;
  unmatched_record_rate: number;
  true_positives: number;
  false_positives: number;
  false_negatives: number;
  total_ground_truth_pairs: number;
}

export interface BenchmarkResponse {
  baseline_run_code: string;
  target_run_code: string;
  division_scope: string;
  chainage_tolerance: number;
  entries: BenchmarkEntry[];
  provenance_note: string;
}

export interface ImportRowError {
  id: number;
  row_number: number;
  severity: "ERROR" | "WARNING";
  error_code: string;
  field_name: string;
  message: string;
  raw_excerpt: string;
}

export interface ImportJobSummary {
  id: string;
  job_code: string;
  dataset_batch_id: string | null;
  filename: string;
  file_format: string;
  file_size_bytes: number;
  file_sha256: string;
  status: string;
  division_scope: string;
  data_source_type: string;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  warning_rows: number;
  duplicate_rows: number;
  missing_rows: number;
  created_at: string;
  committed_at: string | null;
}

export interface ImportJobDetail extends ImportJobSummary {
  source_columns_json: string[];
  field_mapping_json: Record<string, string>;
  sample_rows: Record<string, unknown>[];
  validation_report_json: Record<string, unknown>;
  canonical_fields: string[];
  errors: ImportRowError[];
}

export interface HistoricalComparisonGroup {
  tracking_key: string;
  specimen_code: string | null;
  division_scope: string;
  observation_count: number;
  run_sequences: number[];
  missing_value_count: number;
  duplicate_count: number;
  timestamp_inversions: number;
  readiness_status:
    | "READY_FOR_PHASE_07"
    | "NEEDS_QA_REVIEW"
    | "MISSING_GAPS"
    | "TIMESTAMP_INVERSION"
    | "UNLINKED_ASSET";
  data_source_type: string;
  observations_preview: {
    obs_code: string;
    run_sequence: number | null;
    size_index: number | null;
    amplitude_index: number | null;
    severity_label: string;
  }[];
}

export interface TrackLocation {
  id: string;
  location_code: string;
  parent_id: string | null;
  hierarchy_level: "ZONE" | "DIVISION" | "SECTION" | "BLOCK";
  division_scope: string;
  name: string;
  track_line: string;
  sensitivity_tag: string;
  is_restricted: boolean;
  required_clearance: number;
  is_archived: boolean;
  data_source_type: string;
  asset_count: number;
  created_at: string;
}

export interface LocationTreeNode extends TrackLocation {
  children: LocationTreeNode[];
}

export interface AssetSummary {
  id: string;
  asset_code: string;
  location_id: string;
  location_code: string;
  location_name: string;
  division_scope: string;
  asset_class: "PLAIN_RAIL" | "AT_WELD" | "FB_WELD" | "SWITCH_CROSSING_VIRTUAL";
  rail_side: "LH" | "RH" | "BOTH";
  chainage_index: number;
  profile_label: string;
  lifecycle_status: "ACTIVE" | "MONITORED" | "SCHEDULED_REPLACEMENT" | "REPLACED" | "ARCHIVED";
  verification_status: "UNVERIFIED" | "PENDING_REVIEW" | "ENGINEER_VERIFIED";
  is_restricted: boolean;
  required_clearance: number;
  linked_specimen_id: string | null;
  data_source_type: string;
  archived_at: string | null;
  updated_at: string;
}

export interface AssetListResponse {
  items: AssetSummary[];
  total: number;
  limit: number;
  offset: number;
  summary_counts: {
    total: number;
    active: number;
    monitored: number;
    verified: number;
  };
}

export interface AssetMaintenanceEvent {
  id: string;
  asset_id: string;
  event_type: string;
  event_date: string;
  summary: string;
  recorded_by_user_id: string | null;
  data_source_type: string;
}

export interface LinkedObservationSummary {
  id: string;
  obs_code: string;
  run_sequence: number | null;
  severity_label: string;
  size_index: number | null;
  amplitude_index: number | null;
  has_missing_data_flag: boolean;
  is_duplicate_flag: boolean;
}

export interface AssetProfile extends AssetSummary {
  notes: string;
  installed_at: string;
  created_at: string;
  location_breadcrumb: string[];
  maintenance_events: AssetMaintenanceEvent[];
  linked_observations: LinkedObservationSummary[];
  disclaimer: string;
}

export interface DataQualitySummary {
  total_observations: number;
  complete_observations: number;
  missing_size_count: number;
  missing_amplitude_count: number;
  unlinked_specimen_count: number;
  duplicate_candidate_count: number;
  historical_snapshots_count: number;
  completeness_pct: number;
  issues_present: boolean;
}

export interface DatasetBatch {
  id: string;
  batch_code: string;
  name: string;
  data_source_type: "synthetic" | "authorized";
  schema_version: string;
  generator_version: string;
  random_seed: number | null;
  division_scopes: string[];
  parameters_json: Record<string, unknown>;
  quality_summary_json: Partial<DataQualitySummary>;
  record_count: number;
  disclaimer: string;
  created_by_user_id: string | null;
  created_at: string;
}

export interface InspectionRun {
  id: string;
  run_code: string;
  division_scope: string;
  run_sequence: number;
  run_date: string;
  inspection_mode: string;
  operator_label: string;
  exposure_index: number | null;
  data_source_type: string;
  notes: string;
}

export interface Specimen {
  id: string;
  specimen_code: string;
  division_scope: string;
  specimen_type: string;
  corridor_label: string;
  chainage_index: number;
  rail_side: string;
  data_source_type: string;
  metadata_json: Record<string, unknown>;
}

export interface DefectObservation {
  id: string;
  obs_code: string;
  inspection_run_id: string;
  run_code: string | null;
  run_sequence: number | null;
  specimen_id: string | null;
  specimen_code: string | null;
  track_defect_uid: string | null;
  division_scope: string;
  chainage_index: number;
  zone_label: string;
  defect_family: string;
  severity_label: string;
  size_index: number | null;
  amplitude_index: number | null;
  is_duplicate_flag: boolean;
  has_missing_data_flag: boolean;
  raw_payload_hash: string;
  data_source_type: string;
}

export interface MaintenanceRecord {
  id: string;
  record_code: string;
  specimen_id: string;
  division_scope: string;
  action_type: string;
  action_date: string;
  outcome_notes: string;
  data_source_type: string;
}

export interface SpecimenHistory {
  specimen: Specimen;
  observations: DefectObservation[];
  maintenance_records: MaintenanceRecord[];
  disclaimer: string;
}
