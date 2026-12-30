import type {
  ApiMeta,
  AuditEvent,
  AuditVerifyResponse,
  AuthSessionResponse,
  DatasetBatch,
  DefectObservation,
  InspectionRun,
  MfaConfirmResponse,
  MfaSetupResponse,
  Role,
  ScopeCheckResponse,
  SessionItem,
  SpecimenHistory,
  UserProfile,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

let inMemoryCsrf: string | null = null;

export class ApiError extends Error {
  status: number;
  requestId: string | null;

  constructor(message: string, status: number, requestId: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.requestId = requestId;
  }
}

function readCookie(name: string): string | null {
  const parts = document.cookie.split(";");
  for (const raw of parts) {
    const [k, ...rest] = raw.trim().split("=");
    if (k === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

function getCsrfToken(): string | null {
  return inMemoryCsrf ?? readCookie("rg_csrf");
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRetry = true,
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  if (
    response.status === 401 &&
    allowRetry &&
    !path.startsWith("/api/v1/auth/login") &&
    !path.startsWith("/api/v1/auth/refresh") &&
    !path.startsWith("/api/v1/auth/register") &&
    !path.startsWith("/api/v1/auth/mfa/verify-login")
  ) {
    try {
      const refreshed = await apiRequest<AuthSessionResponse>(
        "/api/v1/auth/refresh",
        { method: "POST" },
        false,
      );
      if (refreshed.csrf_token) {
        inMemoryCsrf = refreshed.csrf_token;
      }
      return apiRequest<T>(path, options, false);
    } catch {
      inMemoryCsrf = null;
    }
  }

  const requestId = response.headers.get("x-request-id");
  if (!response.ok) {
    let detail = `Request failed (HTTP ${response.status}).`;
    try {
      const body = (await response.json()) as { detail?: string; request_id?: string };
      if (body.detail) {
        detail = body.detail;
      }
      throw new ApiError(detail, response.status, body.request_id ?? requestId);
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError(detail, response.status, requestId);
    }
  }

  return (await response.json()) as T;
}

export function clearClientCsrf(): void {
  inMemoryCsrf = null;
}

export async function fetchPlatformMeta(signal?: AbortSignal): Promise<ApiMeta> {
  return apiRequest<ApiMeta>("/api/v1/meta", { signal }, false);
}

export async function registerUser(payload: {
  email: string;
  full_name: string;
  password: string;
}): Promise<UserProfile> {
  return apiRequest<UserProfile>(
    "/api/v1/auth/register",
    { method: "POST", body: JSON.stringify(payload) },
    false,
  );
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await apiRequest<AuthSessionResponse>(
    "/api/v1/auth/login",
    { method: "POST", body: JSON.stringify(payload) },
    false,
  );
  if (res.csrf_token) {
    inMemoryCsrf = res.csrf_token;
  }
  return res;
}

export async function verifyMfaLogin(payload: {
  mfa_challenge_token: string;
  code: string;
}): Promise<AuthSessionResponse> {
  const res = await apiRequest<AuthSessionResponse>(
    "/api/v1/auth/mfa/verify-login",
    { method: "POST", body: JSON.stringify(payload) },
    false,
  );
  if (res.csrf_token) {
    inMemoryCsrf = res.csrf_token;
  }
  return res;
}

export async function logoutUser(): Promise<void> {
  try {
    await apiRequest<{ status: string; message: string }>(
      "/api/v1/auth/logout",
      { method: "POST" },
      false,
    );
  } finally {
    inMemoryCsrf = null;
  }
}

export async function logoutAllSessions(): Promise<{ message: string }> {
  const res = await apiRequest<{ status: string; message: string }>("/api/v1/auth/logout-all", {
    method: "POST",
  });
  inMemoryCsrf = null;
  return res;
}

export async function fetchMe(): Promise<UserProfile> {
  return apiRequest<UserProfile>("/api/v1/auth/me", {}, Boolean(getCsrfToken()));
}

export async function fetchSessions(): Promise<SessionItem[]> {
  return apiRequest<SessionItem[]>("/api/v1/auth/sessions");
}

export async function revokeSession(sessionId: string): Promise<{ message: string }> {
  return apiRequest<{ status: string; message: string }>(
    `/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" },
  );
}

export async function setupMfa(): Promise<MfaSetupResponse> {
  return apiRequest<MfaSetupResponse>("/api/v1/auth/mfa/setup", { method: "POST" });
}

export async function confirmMfa(code: string): Promise<MfaConfirmResponse> {
  return apiRequest<MfaConfirmResponse>("/api/v1/auth/mfa/confirm", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function disableMfa(payload: {
  password: string;
  code: string;
}): Promise<{ message: string }> {
  return apiRequest<{ status: string; message: string }>("/api/v1/auth/mfa/disable", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchDivisions(): Promise<string[]> {
  return apiRequest<string[]>("/api/v1/security/divisions");
}

export async function checkAbacScope(payload: {
  target_division: string;
  required_permission: string;
  required_clearance: number;
}): Promise<ScopeCheckResponse> {
  return apiRequest<ScopeCheckResponse>("/api/v1/security/scope-check", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminFetchUsers(): Promise<UserProfile[]> {
  return apiRequest<UserProfile[]>("/api/v1/admin/users?limit=100");
}

export async function adminUpdateAccess(
  userId: string,
  payload: {
    role: Role;
    division_scopes: string[];
    clearance_level: number;
    is_active: boolean;
  },
): Promise<UserProfile> {
  return apiRequest<UserProfile>(`/api/v1/admin/users/${encodeURIComponent(userId)}/access`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function adminFetchAuditEvents(params: {
  decision?: string;
  action?: string;
}): Promise<AuditEvent[]> {
  const qs = new URLSearchParams({ limit: "100" });
  if (params.decision) qs.set("decision", params.decision);
  if (params.action) qs.set("action", params.action);
  return apiRequest<AuditEvent[]>(`/api/v1/admin/audit-events?${qs.toString()}`);
}

export async function adminVerifyAuditChain(): Promise<AuditVerifyResponse> {
  return apiRequest<AuditVerifyResponse>("/api/v1/admin/audit-events/verify");
}

export async function fetchDatasets(): Promise<DatasetBatch[]> {
  return apiRequest<DatasetBatch[]>("/api/v1/datasets");
}

export async function generateSyntheticDataset(payload: {
  name: string;
  random_seed: number;
  division_scopes: string[];
  specimen_count: number;
  run_count: number;
  missing_value_count: number;
  duplicate_record_count: number;
}): Promise<DatasetBatch> {
  return apiRequest<DatasetBatch>("/api/v1/datasets/generate-synthetic", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchBatchRuns(batchId: string): Promise<InspectionRun[]> {
  return apiRequest<InspectionRun[]>(`/api/v1/datasets/${encodeURIComponent(batchId)}/runs`);
}

export async function fetchBatchObservations(
  batchId: string,
  params: {
    division?: string;
    defect_family?: string;
    severity_label?: string;
    issue_filter?: string;
  } = {},
): Promise<DefectObservation[]> {
  const qs = new URLSearchParams({ limit: "200" });
  if (params.division) qs.set("division", params.division);
  if (params.defect_family) qs.set("defect_family", params.defect_family);
  if (params.severity_label) qs.set("severity_label", params.severity_label);
  if (params.issue_filter) qs.set("issue_filter", params.issue_filter);
  return apiRequest<DefectObservation[]>(
    `/api/v1/datasets/${encodeURIComponent(batchId)}/observations?${qs.toString()}`,
  );
}

export async function fetchSpecimenHistory(specimenId: string): Promise<SpecimenHistory> {
  return apiRequest<SpecimenHistory>(
    `/api/v1/datasets/specimens/${encodeURIComponent(specimenId)}/history`,
  );
}

export async function downloadDatasetExport(
  batchId: string,
  batchCode: string,
  format: "csv" | "json",
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/datasets/${encodeURIComponent(batchId)}/export?format=${format}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) {
    throw new ApiError(`Export failed (HTTP ${response.status}).`, response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${batchCode}_synthetic.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function deleteDatasetBatch(batchId: string): Promise<{ message: string }> {
  return apiRequest<{ status: string; message: string }>(
    `/api/v1/datasets/${encodeURIComponent(batchId)}`,
    { method: "DELETE" },
  );
}
