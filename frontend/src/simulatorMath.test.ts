import { describe, expect, it } from "vitest";

import { fitOls, simulateScenario } from "./simulatorMath";

describe("Maintenance Simulator OLS & Frequency Math", () => {
  it("handles zero growth (stable defect) without forcing positive slope", () => {
    const res = simulateScenario(
      [
        { run_sequence: 1, size_index: 30 },
        { run_sequence: 2, size_index: 30 },
        { run_sequence: 3, size_index: 30 },
        { run_sequence: 4, size_index: 30 },
      ],
      { trafficFactor: 1.5, inspectionFreq: 1, thresholdIdx: 70, interventionDamping: 0.2 },
    );
    expect(res).not.toBeNull();
    expect(res!.baseSlope).toBeCloseTo(0, 5);
    expect(res!.adjSlope).toBeCloseTo(0, 5);
    expect(res!.ols.patternLabel).toBe("Stable");
    expect(res!.trueCross).toBeNull();
  });

  it("handles negative growth (decreasing measurements) faithfully", () => {
    const res = simulateScenario(
      [
        { run_sequence: 1, size_index: 50 },
        { run_sequence: 2, size_index: 46 },
        { run_sequence: 3, size_index: 42 },
        { run_sequence: 4, size_index: 38 },
      ],
      { trafficFactor: 1.2, inspectionFreq: 2, thresholdIdx: 70, interventionDamping: 0.3 },
    );
    expect(res!.baseSlope).toBeCloseTo(-4, 5);
    expect(res!.adjSlope).toBeCloseTo(-4, 5);
    expect(res!.ols.patternLabel).toBe("Decreasing");
    expect(res!.trueCross).toBeNull();
  });

  it("detects positive and accelerating growth", () => {
    const pos = fitOls([
      { run_sequence: 1, size_index: 20 },
      { run_sequence: 2, size_index: 25 },
      { run_sequence: 3, size_index: 30 },
      { run_sequence: 4, size_index: 35 },
    ]);
    expect(pos!.patternLabel).toBe("Increasing");
    expect(pos!.slope).toBeCloseTo(5, 5);

    const acc = fitOls([
      { run_sequence: 1, size_index: 10 },
      { run_sequence: 2, size_index: 12 },
      { run_sequence: 3, size_index: 15 },
      { run_sequence: 4, size_index: 24 },
      { run_sequence: 5, size_index: 36 },
    ]);
    expect(acc!.patternLabel).toBe("Accelerating");
  });

  it("handles irregular intervals, missing observations, and insufficient data", () => {
    expect(fitOls([{ run_sequence: 1, size_index: 20 }])).toBeNull();
    expect(
      fitOls([
        { run_sequence: 1, size_index: 20 },
        { run_sequence: 2, size_index: null },
      ]),
    ).toBeNull();

    const irreg = simulateScenario(
      [
        { run_sequence: 1, size_index: 20 },
        { run_sequence: 3, size_index: null },
        { run_sequence: 5, size_index: 36 },
      ],
      { trafficFactor: 1.0, inspectionFreq: 2, thresholdIdx: 60, interventionDamping: 0.0 },
    );
    expect(irreg).not.toBeNull();
    expect(irreg!.baseSlope).toBeCloseTo(4, 5);
    expect(irreg!.ols.statisticalInterval).toBe(false); // n=2 -> illustrative fallback
  });

  it("calculates threshold crossing h=0, detection delay, traffic, and damping correctly", () => {
    const atThresh = simulateScenario(
      [
        { run_sequence: 1, size_index: 60 },
        { run_sequence: 2, size_index: 75 },
      ],
      { trafficFactor: 1.0, inspectionFreq: 3, thresholdIdx: 70, interventionDamping: 0.0 },
    );
    expect(atThresh!.alreadyAtThreshold).toBe(true);
    expect(atThresh!.trueCross).toBe(0);
    expect(atThresh!.obsCross).toBe(0);
    expect(atThresh!.detectionDelay).toBe(0);

    const delayed = simulateScenario(
      [
        { run_sequence: 1, size_index: 40 },
        { run_sequence: 2, size_index: 50 },
      ],
      { trafficFactor: 1.0, inspectionFreq: 3, thresholdIdx: 60, interventionDamping: 0.0 },
    );
    expect(delayed!.trueCross).toBe(1); // 50 + 10*1 = 60
    expect(delayed!.obsCross).toBe(3); // first check at +3c
    expect(delayed!.detectionDelay).toBe(2);
    expect(delayed!.inspectionsPer6).toBe(2);
    expect(delayed!.resourcePct).toBe(33);

    const damped = simulateScenario(
      [
        { run_sequence: 1, size_index: 40 },
        { run_sequence: 2, size_index: 50 },
      ],
      { trafficFactor: 1.2, inspectionFreq: 1, thresholdIdx: 60, interventionDamping: 0.5 },
    );
    expect(damped!.adjSlope).toBeCloseTo(6, 5); // 10 * 1.2 * 0.5
  });
});
