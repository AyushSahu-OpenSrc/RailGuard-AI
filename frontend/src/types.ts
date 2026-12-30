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

export type AppView = "overview" | "account" | "admin_users" | "admin_audit";
