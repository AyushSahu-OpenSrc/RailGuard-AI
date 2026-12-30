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
  | "datasets"
  | "history"
  | "account"
  | "admin_users"
  | "admin_audit";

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
