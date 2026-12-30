import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
      expect(screen.getByText("Zero Trust Security Overview")).toBeInTheDocument();
    });
    // Admin sees admin & dataset navigation items
    expect(screen.getByRole("button", { name: /track hierarchy/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /asset registry/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /import & validation/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /run comparison/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /datasets & provenance/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /inspection history/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /access management/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /audit log/i })).toBeInTheDocument();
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
      expect(screen.getByText("Zero Trust Security Overview")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /track hierarchy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /asset registry/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /import & validation/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /run comparison/i })).not.toBeInTheDocument();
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
    await waitFor(() => screen.getByRole("button", { name: /datasets & provenance/i }));
    fireEvent.click(screen.getByRole("button", { name: /datasets & provenance/i }));

    await waitFor(() => {
      expect(screen.getByText("Demo Fixture Alpha")).toBeInTheDocument();
    });
    expect(screen.getByText("Dataset Provenance")).toBeInTheDocument();
    expect(screen.getByText("Data Quality Validation")).toBeInTheDocument();
    expect(screen.getAllByText("85.3%").length).toBeGreaterThanOrEqual(1);
  });
});
