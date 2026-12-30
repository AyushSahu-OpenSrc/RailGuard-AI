import {
  fetchAgentWorkflows,
  fetchBatchRuns,
  fetchComparisons,
  fetchDatasets,
  fetchModelVersions,
  fetchTrendRuns,
  generateSyntheticDataset,
  runAgentWorkflow,
  runInspectionComparison,
  runTrendAnalysis,
  seedVirtualHierarchy,
  trainForecastModels,
} from "./api";
import type { AppView, UserProfile } from "./types";

export interface GuidedStep {
  num: number;
  key:
    | "imported"
    | "inspected"
    | "matched"
    | "trends"
    | "forecasted"
    | "twin_ready"
    | "agents_run"
    | "reports_ready";
  shortTitle: string;
  title: string;
  cue: string;
  view: AppView;
  permission?: string;
}

export const GUIDED_WORKFLOW_STEPS: GuidedStep[] = [
  {
    num: 1,
    key: "imported",
    shortTitle: "Load Dataset",
    title: "Load Reproducible Synthetic Dataset",
    cue: "Inspect Small/Medium/Large synthetic USFD presets, seeds, or upload CSV/XLSX files.",
    view: "datasets",
    permission: "analysis:read",
  },
  {
    num: 2,
    key: "imported",
    shortTitle: "Command Center",
    title: "Open RailGuard Command Center",
    cue: "View live workspace KPIs, propagation charts, and the 8-stage pipeline readiness strip.",
    view: "overview",
  },
  {
    num: 3,
    key: "twin_ready",
    shortTitle: "Select Specimen",
    title: "Select Fictional Virtual Specimen",
    cue: "Click any virtual plain-rail circle or weld diamond on the synthetic network diagram.",
    view: "overview",
  },
  {
    num: 4,
    key: "inspected",
    shortTitle: "Inspection History",
    title: "Review Historical Inspections",
    cue: "Step through chronological synthetic USFD cycles, missing flags, and specimen timelines.",
    view: "history",
    permission: "analysis:read",
  },
  {
    num: 5,
    key: "matched",
    shortTitle: "Compare Runs",
    title: "Compare Successive Observations",
    cue: "Evaluate Exact, Greedy & Optimal Hungarian matching and review ambiguous pairs.",
    view: "comparisons",
    permission: "analysis:read",
  },
  {
    num: 6,
    key: "trends",
    shortTitle: "Growth Analytics",
    title: "Display Defect Growth Analytics",
    cue: "Examine Theil-Sen slopes, Mann-Kendall significance, CUSUM jumps & transition matrix.",
    view: "trends",
    permission: "analysis:read",
  },
  {
    num: 7,
    key: "forecasted",
    shortTitle: "ML Forecasting",
    title: "Show ML Research Forecasting",
    cue: "Compare Naive, Linear, Random Forest & Gradient Boosting across 5× asset-grouped splits.",
    view: "predictions",
    permission: "analysis:read",
  },
  {
    num: 8,
    key: "twin_ready",
    shortTitle: "3D Digital Twin",
    title: "Open Interactive 3D Digital Twin",
    cue: "Rotate, zoom, toggle solid/X-ray/cross-section, and play historical progression.",
    view: "digital_twin",
    permission: "analysis:read",
  },
  {
    num: 9,
    key: "agents_run",
    shortTitle: "AI Agents",
    title: "Execute Seven Research Agents",
    cue: "Explore the graphical coordinator pipeline, evidence refs, reconciliation & human gate.",
    view: "agents",
    permission: "analysis:read",
  },
  {
    num: 10,
    key: "reports_ready",
    shortTitle: "Research Report",
    title: "Generate Professional Research Report",
    cue: "Export watermarked PDF, formula-safe CSV, or structured JSON reports with provenance.",
    view: "reports",
    permission: "analysis:read",
  },
];

export async function ensureGuidedDemoReady(
  user: UserProfile,
  onProgress?: (msg: string) => void,
): Promise<{ batchId: string; batchCode: string; createdNew: boolean }> {
  const targetDivs =
    user.division_scopes.includes("*") || user.division_scopes.length === 0
      ? ["NR", "CR"]
      : user.division_scopes.slice(0, 2);

  // 1. Virtual location & asset hierarchy (best-effort)
  if (user.permissions.includes("assets:write")) {
    onProgress?.("Checking virtual track hierarchy & assets…");
    await seedVirtualHierarchy().catch(() => null);
  }

  // 2. Synthetic USFD dataset batch (reuse existing if present for clean idempotency)
  const existing = await fetchDatasets();
  let batch = existing[0] ?? null;
  let createdNew = false;

  if (!batch && user.permissions.includes("datasets:generate")) {
    onProgress?.("Generating reproducible synthetic USFD batch (seed 202607)…");
    batch = await generateSyntheticDataset({
      name: "Guided Evaluator Demo Pack",
      random_seed: 202607,
      division_scopes: targetDivs,
      specimen_count: 10,
      run_count: 5,
      missing_value_count: 2,
      duplicate_record_count: 2,
    });
    createdNew = true;
  }
  if (!batch) {
    throw new Error("No synthetic dataset available for this role scope.");
  }

  // 3. Ensure comparison run exists
  const comparisons = await fetchComparisons().catch(() => []);
  if (comparisons.length === 0 && user.permissions.includes("analysis:read")) {
    onProgress?.("Matching synthetic observations across successive runs…");
    const runs = await fetchBatchRuns(batch.id);
    const sorted = [...runs].sort((a, b) => a.run_sequence - b.run_sequence);
    if (sorted.length >= 2) {
      await runInspectionComparison({
        baseline_run_id: sorted[0]!.id,
        target_run_id: sorted[sorted.length - 1]!.id,
        algorithm: "OPTIMAL_HUNGARIAN",
        chainage_tolerance: 2.0,
        ambiguity_margin: 0.1,
      }).catch(() => null);
    }
  }

  // 4. Ensure trend analysis exists
  const trends = await fetchTrendRuns().catch(() => []);
  if (trends.length === 0) {
    onProgress?.("Computing Theil-Sen / Mann-Kendall defect growth trends…");
    await runTrendAnalysis({
      dataset_batch_id: batch.id,
      grouping_mode: "TRACK_DEFECT_UID",
      noise_floor: 2.5,
      significance_alpha: 0.05,
      change_threshold: 8.0,
    }).catch(() => null);
  }

  // 5. Ensure ML model suite exists
  const models = await fetchModelVersions().catch(() => []);
  if (models.length === 0) {
    onProgress?.("Training reproducible baseline & ensemble forecasting models…");
    await trainForecastModels({
      dataset_batch_id: batch.id,
      random_seed: 42,
      horizon_runs: 1,
      repeated_splits: 5,
    }).catch(() => null);
  }

  // 6. Ensure 7-agent advisory workflow exists
  const wfs = await fetchAgentWorkflows().catch(() => []);
  if (wfs.length === 0) {
    onProgress?.("Running 7 bounded deterministic advisory agents…");
    await runAgentWorkflow({
      dataset_batch_id: batch.id,
      objective:
        "Synthesize advisory research summary across QA, comparisons, trends, and uncertainty.",
    }).catch(() => null);
  }

  return { batchId: batch.id, batchCode: batch.batch_code, createdNew };
}
