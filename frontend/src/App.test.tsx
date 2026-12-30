import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

const META_FIXTURE = {
  app_name: "RailGuard AI",
  version: "0.3.0",
  phase: "phase-03-zero-trust-security",
  problem_statement: "PS 07 - Defect Growth Propagation Analysis in Rails and Welds",
  data_source_mode: "synthetic" as const,
  advisory_only: true,
  autonomous_control_enabled: false,
  ai_provider: "deterministic_local",
};

const VIEWER_FIXTURE = {
  id: "user-viewer-1",
  email: "viewer@railguard-demo.org",
  full_name: "Viewer Demo",
  role: "viewer" as const,
  permissions: ["auth:self", "meta:read", "scope:check"],
  division_scopes: [],
  clearance_level: 1,
  is_active: true,
  mfa_enabled: false,
  recovery_codes_remaining: 0,
  created_at: "2026-12-30T05:00:00Z",
};

const ADMIN_FIXTURE = {
  id: "user-admin-1",
  email: "admin@railguard-demo.org",
  full_name: "Admin Demo",
  role: "security_admin" as const,
  permissions: [
    "auth:self",
    "meta:read",
    "scope:check",
    "analysis:read",
    "datasets:generate",
    "assets:read",
    "assets:write",
    "review:write",
    "admin:users:read",
    "admin:users:write",
    "admin:audit:read",
    "admin:audit:verify",
  ],
  division_scopes: ["*"],
  clearance_level: 3,
  is_active: true,
  mfa_enabled: true,
  recovery_codes_remaining: 8,
  created_at: "2026-12-30T05:00:00Z",
};

function makeResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("RailGuard AI Phase 03 Auth & Security UI", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows light glass sign-in screen with mandatory banners when unauthenticated", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      return makeResponse(401, { detail: "Authentication required." });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /open workspace login/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/Intelligent Defect Growth Propagation Analysis/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /open workspace login/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /sign in securely/i })).toBeInTheDocument();
    });
    expect(screen.getByText("SYNTHETIC RESEARCH DATA")).toBeInTheDocument();
    expect(screen.getByText("ADVISORY ONLY — HUMAN REVIEW REQUIRED")).toBeInTheDocument();
  });

  it("handles MFA login challenge flow cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      if (url.endsWith("/api/v1/auth/me")) return makeResponse(401, { detail: "Unauth" });
      if (url.endsWith("/api/v1/auth/refresh")) return makeResponse(401, { detail: "No refresh" });
      if (url.endsWith("/api/v1/auth/login")) {
        return makeResponse(200, {
          mfa_required: true,
          mfa_challenge_token: "challenge-token-1234567890",
          csrf_token: null,
          user: null,
          message: "MFA required",
        });
      }
      if (url.endsWith("/api/v1/auth/mfa/verify-login")) {
        return makeResponse(200, {
          mfa_required: false,
          mfa_challenge_token: null,
          csrf_token: "csrf-abc",
          user: ADMIN_FIXTURE,
          message: "OK",
        });
      }
      if (url.endsWith("/api/v1/security/divisions")) {
        return makeResponse(200, ["NR", "CR"]);
      }
      return makeResponse(200, []);
    });

    render(<App />);
    await waitFor(() => screen.getByRole("button", { name: /open workspace login/i }));
    fireEvent.click(screen.getByRole("button", { name: /open workspace login/i }));
    await waitFor(() => screen.getByLabelText(/email address/i));

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "admin@railguard-demo.org" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "StrongPass!2026#" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in securely/i }));

    await waitFor(() => {
      expect(screen.getByText("Multi-Factor Verification")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/verification \/ recovery code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /verify & sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Research & Zero Trust Overview")).toBeInTheDocument();
    });
    // Admin sees admin & dataset navigation items in primary sidebar
    const nav = within(screen.getByRole("navigation", { name: /primary navigation/i }));
    expect(nav.getByRole("button", { name: /track hierarchy/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /asset registry/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /import & validation/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /run comparison/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /trend analysis/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /datasets & provenance/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /inspection history/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /access management/i })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: /audit log/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /notifications/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /user profile menu/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /collapse sidebar/i }));
    expect(screen.getByRole("button", { name: /expand sidebar/i })).toBeInTheDocument();
  });

  it("hides admin navigation for least-privilege Viewer and evaluates ABAC deny", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      if (url.endsWith("/api/v1/auth/me")) return makeResponse(200, VIEWER_FIXTURE);
      if (url.endsWith("/api/v1/security/divisions")) return makeResponse(200, ["NR", "CR"]);
      if (url.endsWith("/api/v1/security/scope-check")) {
        return makeResponse(200, {
          allowed: false,
          reason: "Role 'viewer' lacks required permission 'analysis:read'.",
          evaluated_role: "viewer",
          evaluated_division: "NR",
          required_permission: "analysis:read",
          required_clearance: 1,
          user_clearance: 1,
          user_scopes: [],
        });
      }
      return makeResponse(200, []);
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Research & Zero Trust Overview")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /track hierarchy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /asset registry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /import & validation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /run comparison/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /trend analysis/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /datasets & provenance/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /inspection history/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /access management/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /audit log/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /evaluate access policy/i }));
    await waitFor(() => {
      expect(screen.getByText("DENY")).toBeInTheDocument();
    });
  });

  it("validates password policy mismatch on registration", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      return makeResponse(401, { detail: "Unauth" });
    });

    render(<App />);
    await waitFor(() => screen.getByRole("button", { name: /open workspace login/i }));
    fireEvent.click(screen.getByRole("button", { name: /open workspace login/i }));
    await waitFor(() => screen.getByRole("tab", { name: /create account/i }));
    fireEvent.click(screen.getByRole("tab", { name: /create account/i }));

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Priya" } });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "priya@railguard-demo.org" },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: "ValidPass!2026#" },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: "MismatchPass!2026#" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^create account$/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/do not match/i);
  });

  it("renders synthetic dataset provenance and quality panel for authorized users", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      if (url.endsWith("/api/v1/auth/me")) return makeResponse(200, ADMIN_FIXTURE);
      if (url.endsWith("/api/v1/security/divisions")) return makeResponse(200, ["NR", "CR"]);
      if (url.endsWith("/api/v1/datasets")) {
        return makeResponse(200, [
          {
            id: "batch-1",
            batch_code: "SYN-202607-ABC123",
            name: "Demo Fixture Alpha",
            data_source_type: "synthetic",
            schema_version: "1.0.0",
            generator_version: "0.4.0",
            random_seed: 202607,
            division_scopes: ["NR", "CR"],
            parameters_json: { specimen_count: 8, run_count: 4 },
            quality_summary_json: {
              total_observations: 34,
              complete_observations: 29,
              missing_size_count: 1,
              missing_amplitude_count: 1,
              unlinked_specimen_count: 1,
              duplicate_candidate_count: 2,
              historical_snapshots_count: 34,
              completeness_pct: 85.29,
              issues_present: true,
            },
            record_count: 34,
            disclaimer: "SYNTHETIC RESEARCH DATA ONLY",
            created_by_user_id: "user-admin-1",
            created_at: "2026-12-30T05:00:00Z",
          },
        ]);
      }
      return makeResponse(200, []);
    });

    render(<App />);
    await waitFor(() => screen.getByRole("navigation", { name: /primary navigation/i }));
    const nav = within(screen.getByRole("navigation", { name: /primary navigation/i }));
    fireEvent.click(nav.getByRole("button", { name: /datasets & provenance/i }));

    await waitFor(() => {
      expect(screen.getByText("Demo Fixture Alpha")).toBeInTheDocument();
    });
    expect(screen.getByText("Dataset Provenance")).toBeInTheDocument();
    expect(screen.getByText("Data Quality Validation")).toBeInTheDocument();
    expect(screen.getAllByText("85.3%").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Phase 08 trend analysis dashboard and transitions tab", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/meta")) return makeResponse(200, META_FIXTURE);
      if (url.endsWith("/api/v1/auth/me")) return makeResponse(200, ADMIN_FIXTURE);
      if (url.endsWith("/api/v1/security/divisions")) return makeResponse(200, ["NR", "CR"]);
      if (url.endsWith("/api/v1/datasets")) {
        return makeResponse(200, [
          {
            id: "batch-1",
            batch_code: "SYN-808",
            name: "Trend Fixture",
            data_source_type: "synthetic",
            schema_version: "1.0.0",
            generator_version: "0.4.0",
            random_seed: 808,
            division_scopes: ["NR"],
            parameters_json: {},
            quality_summary_json: {},
            record_count: 20,
            disclaimer: "SYNTHETIC RESEARCH DATA ONLY",
            created_by_user_id: "user-admin-1",
            created_at: "2026-12-30T05:00:00Z",
          },
        ]);
      }
      if (url.endsWith("/api/v1/trends")) {
        return makeResponse(200, [
          {
            id: "trun-1",
            analysis_code: "TRD-DEMO01",
            dataset_batch_id: "batch-1",
            batch_code: "SYN-808",
            division_scope: "NR",
            grouping_mode: "TRACK_DEFECT_UID",
            noise_floor: 2.5,
            significance_alpha: 0.05,
            change_threshold: 8.0,
            summary_json: {
              total_tracks: 1,
              usable_tracks: 1,
              accelerating_tracks: 1,
              steady_growth_tracks: 0,
              noisy_growth_tracks: 0,
              stable_tracks: 0,
              artifact_or_volatile_tracks: 0,
              insufficient_data_tracks: 0,
              total_change_events: 1,
              change_event_tracks: 1,
              escalated_tracks: 1,
              excluded_duplicates: 0,
              excluded_missing: 0,
            },
            data_source_type: "synthetic",
            created_at: "2026-12-30T06:00:00Z",
          },
        ]);
      }
      if (url.endsWith("/api/v1/trends/trun-1")) {
        return makeResponse(200, {
          id: "trun-1",
          analysis_code: "TRD-DEMO01",
          dataset_batch_id: "batch-1",
          batch_code: "SYN-808",
          division_scope: "NR",
          grouping_mode: "TRACK_DEFECT_UID",
          noise_floor: 2.5,
          significance_alpha: 0.05,
          change_threshold: 8.0,
          summary_json: {
            total_tracks: 1,
            usable_tracks: 1,
            accelerating_tracks: 1,
            steady_growth_tracks: 0,
            noisy_growth_tracks: 0,
            stable_tracks: 0,
            artifact_or_volatile_tracks: 0,
            insufficient_data_tracks: 0,
            total_change_events: 1,
            change_event_tracks: 1,
            escalated_tracks: 1,
            excluded_duplicates: 0,
            excluded_missing: 0,
          },
          data_source_type: "synthetic",
          created_at: "2026-12-30T06:00:00Z",
          transition_matrix: {
            labels: ["OBS_DEMO", "REM_DEMO", "IMR_DEMO", "UNKNOWN_DEMO"],
            counts: {
              OBS_DEMO: { OBS_DEMO: 2, REM_DEMO: 1, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              REM_DEMO: { OBS_DEMO: 0, REM_DEMO: 1, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              IMR_DEMO: { OBS_DEMO: 0, REM_DEMO: 0, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              UNKNOWN_DEMO: { OBS_DEMO: 0, REM_DEMO: 0, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
            },
            probabilities: {
              OBS_DEMO: { OBS_DEMO: 0.67, REM_DEMO: 0.33, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              REM_DEMO: { OBS_DEMO: 0, REM_DEMO: 1, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              IMR_DEMO: { OBS_DEMO: 0, REM_DEMO: 0, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
              UNKNOWN_DEMO: { OBS_DEMO: 0, REM_DEMO: 0, IMR_DEMO: 0, UNKNOWN_DEMO: 0 },
            },
            total_transitions: 4,
            escalation_count: 1,
            deescalation_count: 0,
            unchanged_count: 3,
          },
          cohorts: [],
          tracks: [
            {
              id: "trk-1",
              track_key: "DF-NR-001",
              specimen_id: "sp-1",
              specimen_code: "VR-NR-001",
              latest_obs_id: "o-5",
              specimen_type: "AT_WELD_VIRTUAL",
              division_scope: "NR",
              zone_label: "WELD_ZONE",
              defect_family: "WELD_INCLUSION_SIM",
              usable_points: 5,
              excluded_duplicates: 0,
              excluded_missing: 0,
              latest_size_index: 48.0,
              latest_severity: "REM_DEMO",
              total_size_change: 28.0,
              ols_slope_per_run: 6.7,
              ols_intercept: 10.3,
              ols_r_squared: 0.91,
              theil_sen_slope_per_run: 6.0,
              slope_per_exposure: 0.4,
              slope_per_90d: 6.0,
              residual_std: 2.1,
              mk_s_stat: 10,
              mk_z_score: 2.2,
              mk_p_value: 0.027,
              trend_classification: "ACCELERATING_GROWTH",
              change_detected: true,
              change_event_count: 1,
              max_severity_escalated: true,
              points: [],
              change_events: [],
              explanation_text: "Statistically supported accelerating growth.",
              flagged_review_id: null,
            },
          ],
          disclaimer: "SYNTHETIC RESEARCH DATA ONLY",
        });
      }
      return makeResponse(200, []);
    });

    render(<App />);
    await waitFor(() => screen.getByRole("navigation", { name: /primary navigation/i }));
    const nav = within(screen.getByRole("navigation", { name: /primary navigation/i }));
    fireEvent.click(nav.getByRole("button", { name: /trend analysis/i }));

    await waitFor(
      () => {
        expect(screen.getByText("DF-NR-001")).toBeInTheDocument();
      },
      { timeout: 10000 },
    );
    expect(screen.getAllByText("Accelerating").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("tab", { name: /transitions & cohorts/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /transitions & cohorts/i }));
    expect(screen.getByText("Illustrative Demo Severity Transition Matrix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /accessible table view/i }));
    expect(screen.getByText("Mean Slope")).toBeInTheDocument();
  });
});
