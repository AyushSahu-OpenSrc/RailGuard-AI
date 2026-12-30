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

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

export async function fetchPlatformMeta(signal?: AbortSignal): Promise<ApiMeta> {
  const response = await fetch(`${API_BASE}/api/v1/meta`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(`API returned HTTP ${response.status}`);
  }
  return (await response.json()) as ApiMeta;
}
