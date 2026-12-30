import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

describe("App baseline shell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders mandatory synthetic and advisory banners in light theme", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        app_name: "RailGuard AI",
        version: "0.2.0",
        phase: "phase-02-baseline",
        problem_statement: "PS 07 - Defect Growth Propagation Analysis in Rails and Welds",
        data_source_mode: "synthetic",
        advisory_only: true,
        autonomous_control_enabled: false,
        ai_provider: "deterministic_local",
      }),
    } as Response);

    render(<App />);

    expect(screen.getByText("RailGuard AI")).toBeInTheDocument();
    expect(screen.getByText("SYNTHETIC RESEARCH DATA")).toBeInTheDocument();
    expect(screen.getByText("ADVISORY ONLY — HUMAN REVIEW REQUIRED")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Connected · v0.2.0")).toBeInTheDocument();
    });
  });

  it("handles unreachable backend gracefully", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network offline"));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("API Offline")).toBeInTheDocument();
    });
    expect(screen.getByText("Network offline")).toBeInTheDocument();
  });
});
