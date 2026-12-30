import type {
  AgentWorkflowItem,
  ApiMeta,
  AssetListResponse,
  AssetMaintenanceEvent,
  AssetProfile,
  AuditEvent,
  AuditVerifyResponse,
  AuthSessionResponse,
  BenchmarkResponse,
  ComparisonDetail,
  ComparisonSummary,
  DashboardSummary,
  DatasetBatch,
  HumanReviewItem,
  MatchAlgorithm,
  ModelVersionItem,
  DefectObservation,
  HistoricalComparisonGroup,
  ImportJobDetail,
  ImportJobSummary,
  InspectionRun,
  LocationTreeNode,
  MfaConfirmResponse,
  MfaSetupResponse,
  ReportCatalogItem,
  Role,
  ScopeCheckResponse,
  SessionItem,
  SpecimenHistory,
  TrackLocation,
  TrendRunDetail,
  TrendRunSummary,
  TrendTrackResult,
  TwinSpecimenItem,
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
  experiment_tier?: "SMALL" | "MEDIUM" | "LARGE" | "CUSTOM";
  specimen_count: number;
  run_count: number;
  missing_value_count: number;
  duplicate_record_count: number;
  noise_scale?: number;
  inconsistency_rate?: number;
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

export async function fetchLocationHierarchy(includeArchived = false): Promise<LocationTreeNode[]> {
  return apiRequest<LocationTreeNode[]>(
    `/api/v1/locations/hierarchy?include_archived=${String(includeArchived)}`,
  );
}

export async function fetchLocations(includeArchived = false): Promise<TrackLocation[]> {
  return apiRequest<TrackLocation[]>(
    `/api/v1/locations?include_archived=${String(includeArchived)}`,
  );
}

export async function createLocation(payload: {
  location_code: string;
  parent_id: string | null;
  hierarchy_level: "ZONE" | "DIVISION" | "SECTION" | "BLOCK";
  division_scope: string;
  name: string;
  track_line: "UP" | "DOWN" | "SINGLE" | "NA";
  sensitivity_tag: string;
  is_restricted: boolean;
  required_clearance: number;
}): Promise<TrackLocation> {
  return apiRequest<TrackLocation>("/api/v1/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function seedVirtualHierarchy(): Promise<{
  created_locations: number;
  created_assets: number;
  message: string;
}> {
  return apiRequest("/api/v1/assets/seed-virtual", { method: "POST" });
}

export async function fetchAssets(params: {
  q?: string;
  division_scope?: string;
  location_id?: string;
  asset_class?: string;
  lifecycle_status?: string;
  verification_status?: string;
  include_archived?: boolean;
  limit?: number;
  offset?: number;
}): Promise<AssetListResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.division_scope) qs.set("division_scope", params.division_scope);
  if (params.location_id) qs.set("location_id", params.location_id);
  if (params.asset_class) qs.set("asset_class", params.asset_class);
  if (params.lifecycle_status) qs.set("lifecycle_status", params.lifecycle_status);
  if (params.verification_status) qs.set("verification_status", params.verification_status);
  if (params.include_archived) qs.set("include_archived", "true");
  qs.set("limit", String(params.limit ?? 15));
  qs.set("offset", String(params.offset ?? 0));
  return apiRequest<AssetListResponse>(`/api/v1/assets?${qs.toString()}`);
}

export async function fetchAssetProfile(assetId: string): Promise<AssetProfile> {
  return apiRequest<AssetProfile>(`/api/v1/assets/${encodeURIComponent(assetId)}`);
}

export async function createAsset(payload: {
  asset_code: string;
  location_id: string;
  asset_class: "PLAIN_RAIL" | "AT_WELD" | "FB_WELD" | "SWITCH_CROSSING_VIRTUAL";
  rail_side: "LH" | "RH" | "BOTH";
  chainage_index: number;
  profile_label: string;
  lifecycle_status: string;
  verification_status: string;
  is_restricted: boolean;
  required_clearance: number;
  notes: string;
}): Promise<AssetProfile> {
  return apiRequest<AssetProfile>("/api/v1/assets", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateAsset(
  assetId: string,
  payload: {
    lifecycle_status?: string;
    verification_status?: string;
    notes?: string;
    is_restricted?: boolean;
    required_clearance?: number;
  },
): Promise<AssetProfile> {
  return apiRequest<AssetProfile>(`/api/v1/assets/${encodeURIComponent(assetId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function archiveAsset(assetId: string): Promise<AssetProfile> {
  return apiRequest<AssetProfile>(`/api/v1/assets/${encodeURIComponent(assetId)}/archive`, {
    method: "POST",
  });
}

export async function addAssetMaintenance(
  assetId: string,
  payload: { event_type: string; summary: string },
): Promise<AssetMaintenanceEvent> {
  return apiRequest<AssetMaintenanceEvent>(
    `/api/v1/assets/${encodeURIComponent(assetId)}/maintenance`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export async function uploadImportPreview(
  file: File,
  divisionScope: string,
): Promise<ImportJobDetail> {
  const form = new FormData();
  form.append("file", file);
  const csrf = getCsrfToken();
  const headers = new Headers();
  if (csrf) headers.set("X-CSRF-Token", csrf);

  const response = await fetch(
    `${API_BASE}/api/v1/imports/preview?division_scope=${encodeURIComponent(divisionScope)}`,
    {
      method: "POST",
      body: form,
      headers,
      credentials: "include",
    },
  );
  if (!response.ok) {
    let msg = `Upload failed (HTTP ${response.status}).`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) msg = body.detail;
    } catch {
      // keep default message
    }
    throw new ApiError(msg, response.status);
  }
  return (await response.json()) as ImportJobDetail;
}

export async function revalidateImportJob(
  jobId: string,
  fieldMapping: Record<string, string>,
): Promise<ImportJobDetail> {
  return apiRequest<ImportJobDetail>(`/api/v1/imports/${encodeURIComponent(jobId)}/validate`, {
    method: "POST",
    body: JSON.stringify({ field_mapping: fieldMapping }),
  });
}

export async function commitImportJob(
  jobId: string,
  batchName: string,
  allowWarnings = true,
): Promise<DatasetBatch> {
  return apiRequest<DatasetBatch>(`/api/v1/imports/${encodeURIComponent(jobId)}/commit`, {
    method: "POST",
    body: JSON.stringify({ batch_name: batchName, allow_warnings: allowWarnings }),
  });
}

export async function submitManualObservation(payload: {
  obs_code: string;
  division_scope: string;
  run_code: string;
  run_sequence: number;
  run_date: string;
  specimen_code: string | null;
  chainage_index: number;
  zone_label: string;
  defect_family: string;
  severity_label: string;
  size_index: number | null;
  amplitude_index: number | null;
  unit_system: string;
  batch_name: string;
}): Promise<DatasetBatch> {
  return apiRequest<DatasetBatch>("/api/v1/imports/manual-entry", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchImportJobs(): Promise<ImportJobSummary[]> {
  return apiRequest<ImportJobSummary[]>("/api/v1/imports/jobs");
}

export async function fetchImportJobDetail(jobId: string): Promise<ImportJobDetail> {
  return apiRequest<ImportJobDetail>(`/api/v1/imports/jobs/${encodeURIComponent(jobId)}`);
}

export async function fetchHistoricalSummary(): Promise<HistoricalComparisonGroup[]> {
  return apiRequest<HistoricalComparisonGroup[]>("/api/v1/imports/historical-summary");
}

export async function downloadSampleImportCsv(): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/imports/sample-csv`, {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) throw new ApiError("Could not download sample CSV.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "railguard_sample_synthetic.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadImportErrorCsv(jobId: string, jobCode: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/imports/jobs/${encodeURIComponent(jobId)}/error-report`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) throw new ApiError("Could not download validation report.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${jobCode}_validation_report.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function runInspectionComparison(payload: {
  baseline_run_id: string;
  target_run_id: string;
  algorithm: MatchAlgorithm;
  chainage_tolerance: number;
  ambiguity_margin: number;
}): Promise<ComparisonDetail> {
  return apiRequest<ComparisonDetail>("/api/v1/comparisons/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function benchmarkMatchingAlgorithms(payload: {
  baseline_run_id: string;
  target_run_id: string;
  chainage_tolerance: number;
  ambiguity_margin: number;
}): Promise<BenchmarkResponse> {
  return apiRequest<BenchmarkResponse>("/api/v1/comparisons/benchmark", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchComparisons(): Promise<ComparisonSummary[]> {
  return apiRequest<ComparisonSummary[]>("/api/v1/comparisons");
}

export async function fetchComparisonDetail(id: string): Promise<ComparisonDetail> {
  return apiRequest<ComparisonDetail>(`/api/v1/comparisons/${encodeURIComponent(id)}`);
}

export async function reviewMatchItem(
  comparisonId: string,
  itemId: string,
  payload: { decision: "CONFIRMED" | "REJECTED"; rationale: string },
): Promise<ComparisonDetail> {
  return apiRequest<ComparisonDetail>(
    `/api/v1/comparisons/${encodeURIComponent(comparisonId)}/items/${encodeURIComponent(itemId)}/review`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

export async function downloadComparisonExport(
  comparisonId: string,
  comparisonCode: string,
  format: "csv" | "json",
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/comparisons/${encodeURIComponent(comparisonId)}/export?format=${format}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) throw new ApiError("Comparison export failed.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${comparisonCode}_comparison.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function runTrendAnalysis(payload: {
  dataset_batch_id: string;
  division_scope?: string | null;
  grouping_mode: "TRACK_DEFECT_UID" | "SPECIMEN_CODE";
  noise_floor: number;
  significance_alpha: number;
  change_threshold: number;
}): Promise<TrendRunDetail> {
  return apiRequest<TrendRunDetail>("/api/v1/trends/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchTrendRuns(): Promise<TrendRunSummary[]> {
  return apiRequest<TrendRunSummary[]>("/api/v1/trends");
}

export async function fetchTrendRunDetail(runId: string): Promise<TrendRunDetail> {
  return apiRequest<TrendRunDetail>(`/api/v1/trends/${encodeURIComponent(runId)}`);
}

export async function flagTrackForReview(
  runId: string,
  trackId: string,
  rationale: string,
): Promise<TrendTrackResult> {
  return apiRequest<TrendTrackResult>(
    `/api/v1/trends/${encodeURIComponent(runId)}/tracks/${encodeURIComponent(trackId)}/flag-review`,
    { method: "POST", body: JSON.stringify({ rationale }) },
  );
}

export async function downloadTrendExport(
  runId: string,
  analysisCode: string,
  format: "csv" | "json",
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/trends/${encodeURIComponent(runId)}/export?format=${format}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) throw new ApiError("Trend export failed.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${analysisCode}_trends.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Phase 10: Predictions API
export async function trainForecastModels(payload: {
  dataset_batch_id: string;
  division_scope?: string | null;
  random_seed: number;
  horizon_runs: number;
  repeated_splits?: number;
}): Promise<ModelVersionItem> {
  return apiRequest<ModelVersionItem>("/api/v1/predictions/train", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchModelVersions(): Promise<ModelVersionItem[]> {
  return apiRequest<ModelVersionItem[]>("/api/v1/predictions/models");
}

export async function downloadModelExport(
  modelId: string,
  modelCode: string,
  format: "csv" | "json",
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/predictions/models/${encodeURIComponent(modelId)}/export?format=${format}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) throw new ApiError("Model export failed.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${modelCode}_models.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Phase 11: Digital Twin API
export async function fetchTwinSpecimens(datasetBatchId?: string): Promise<{
  batch: { id: string; batch_code: string; name: string } | null;
  specimens: TwinSpecimenItem[];
  assumptions?: string[];
  disclaimer: string;
}> {
  const q = datasetBatchId ? `?dataset_batch_id=${encodeURIComponent(datasetBatchId)}` : "";
  return apiRequest(`/api/v1/digital-twin/specimens${q}`);
}

// Phase 12: Bounded Agentic AI API
export async function runAgentWorkflow(payload: {
  dataset_batch_id: string;
  objective: string;
}): Promise<AgentWorkflowItem> {
  return apiRequest<AgentWorkflowItem>("/api/v1/agents/workflows/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAgentWorkflows(): Promise<AgentWorkflowItem[]> {
  return apiRequest<AgentWorkflowItem[]>("/api/v1/agents/workflows");
}

export async function approveAgentWorkflow(
  workflowId: string,
  decision: "APPROVED_ADVISORY" | "REJECTED",
  rationale: string,
): Promise<AgentWorkflowItem> {
  return apiRequest<AgentWorkflowItem>(
    `/api/v1/agents/workflows/${encodeURIComponent(workflowId)}/approve`,
    { method: "POST", body: JSON.stringify({ decision, rationale }) },
  );
}

// Phase 13: Reports & Human Review API
export async function fetchReportCatalog(params: {
  report_type?: string;
  search?: string;
  batch_id?: string;
}): Promise<{ items: ReportCatalogItem[]; total: number; disclaimer: string }> {
  const qs = new URLSearchParams();
  if (params.report_type && params.report_type !== "ALL") qs.set("report_type", params.report_type);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.batch_id && params.batch_id !== "ALL") qs.set("batch_id", params.batch_id);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest(`/api/v1/reports/catalog${suffix}`);
}

export async function downloadCentralReport(
  reportType: string,
  itemId: string,
  code: string,
  format: "pdf" | "csv" | "json",
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/v1/reports/export/${encodeURIComponent(reportType)}/${encodeURIComponent(itemId)}?format=${format}`,
    { method: "GET", credentials: "include" },
  );
  if (!response.ok) throw new ApiError("Report export failed.", response.status);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${code}_${reportType}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchHumanReviews(): Promise<HumanReviewItem[]> {
  return apiRequest<HumanReviewItem[]>("/api/v1/reports/reviews");
}

export async function decideHumanReview(
  reviewId: string,
  reviewStatus: "UNDER_REVIEW" | "ACKNOWLEDGED" | "DISMISSED_ARTIFACT",
  rationale: string,
): Promise<{ id: string; review_status: string; rationale: string }> {
  return apiRequest(`/api/v1/reports/reviews/${encodeURIComponent(reviewId)}/decide`, {
    method: "POST",
    body: JSON.stringify({ review_status: reviewStatus, rationale }),
  });
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/api/v1/dashboard/summary");
}

export interface SensitivityPoint {
  condition: string;
  level_label: string;
  level_value: number;
  status: string;
  usable_pairs: number;
  unique_tracks: number;
  best_model: string | null;
  best_test_rmse: number | null;
  best_test_mae: number | null;
  baseline_test_rmse: number | null;
  coverage_90_pct: number | null;
  interval_half_width_90: number | null;
  elapsed_ms: number;
}

export interface SensitivityReport {
  dataset_batch_id: string;
  batch_code: string;
  random_seed: number;
  repeated_splits: number;
  total_input_observations: number;
  independent_assets: number;
  irregular_interval_rate_pct: number;
  missing_sweep: SensitivityPoint[];
  noise_sweep: SensitivityPoint[];
  outlier_sweep: SensitivityPoint[];
  duplicate_sweep: SensitivityPoint[];
  temporal_holdout: {
    train_pairs: number;
    test_pairs: number;
    models: {
      model_name: string;
      train_pairs: number;
      test_pairs: number;
      mae: number;
      rmse: number;
      r2: number;
      vs_baseline_rmse_pct: number;
      training_ms: number;
      inference_ms: number;
    }[];
  };
  rolling_origin_backtest?: {
    cutoff_sequence: number;
    train_pairs: number;
    test_pairs: number;
    persistence_rmse: number;
    linear_regression_rmse: number;
    winner: string;
  }[];
  sparse_history_sweep?: SensitivityPoint[];
  disclaimer: string;
}

export async function runSensitivityExperiments(payload: {
  dataset_batch_id: string;
  random_seed?: number;
  repeated_splits?: number;
}): Promise<SensitivityReport> {
  return apiRequest<SensitivityReport>("/api/v1/predictions/sensitivity", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
