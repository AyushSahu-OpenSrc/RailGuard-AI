export interface SimPointInput {
  run_sequence: number;
  size_index: number | null;
}

export interface OlsFit {
  slope: number;
  intercept: number;
  xMean: number;
  sxx: number;
  residualStd: number;
  n: number;
  statisticalInterval: boolean;
  patternLabel: "Accelerating" | "Increasing" | "Stable" | "Decreasing" | "Noisy";
}

export interface ScenarioResult {
  ols: OlsFit;
  baseSlope: number;
  adjSlope: number;
  alreadyAtThreshold: boolean;
  trueCross: number | null;
  obsCross: number | null;
  detectionDelay: number | null;
  scheduledCycles: string[];
  inspectionsPer6: number;
  resourcePct: number;
  points: {
    h: number;
    baseline: number;
    scenario: number;
    low: number;
    high: number;
    scheduled: boolean;
  }[];
}

export function fitOls(rawTimeline: SimPointInput[]): OlsFit | null {
  const timeline = rawTimeline
    .filter((p): p is { run_sequence: number; size_index: number } => p.size_index !== null)
    .sort((a, b) => a.run_sequence - b.run_sequence);
  const n = timeline.length;
  if (n < 2) return null;
  const xs = timeline.map((p) => p.run_sequence);
  const ys = timeline.map((p) => p.size_index);
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - xMean;
    sxx += dx * dx;
    sxy += dx * (ys[i]! - yMean);
  }
  if (sxx <= 1e-9) return null;
  const slope = sxy / sxx;
  const intercept = yMean - slope * xMean;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = ys[i]! - (intercept + slope * xs[i]!);
    sse += err * err;
  }
  const df = Math.max(1, n - 2);
  const residualStd = n > 2 ? Math.sqrt(sse / df) : 0;

  let accel = false;
  if (n >= 4) {
    const mid = Math.floor(n / 2);
    const s1 = (ys[mid]! - ys[0]!) / Math.max(1, xs[mid]! - xs[0]!);
    const s2 = (ys[n - 1]! - ys[mid]!) / Math.max(1, xs[n - 1]! - xs[mid]!);
    accel = s2 > s1 + 1.2 && slope > 0.35;
  }
  let patternLabel: OlsFit["patternLabel"] = "Stable";
  if (accel) patternLabel = "Accelerating";
  else if (residualStd > 8.5 && Math.abs(slope) < 2.0) patternLabel = "Noisy";
  else if (slope < -0.35) patternLabel = "Decreasing";
  else if (slope > 0.35) patternLabel = "Increasing";

  return {
    slope,
    intercept,
    xMean,
    sxx,
    residualStd,
    n,
    statisticalInterval: n >= 4 && residualStd > 0,
    patternLabel,
  };
}

export function simulateScenario(
  rawTimeline: SimPointInput[],
  params: {
    trafficFactor: number;
    inspectionFreq: number;
    thresholdIdx: number;
    interventionDamping: number;
    horizon?: number;
  },
): ScenarioResult | null {
  const timeline = rawTimeline
    .filter((p): p is { run_sequence: number; size_index: number } => p.size_index !== null)
    .sort((a, b) => a.run_sequence - b.run_sequence);
  const ols = fitOls(timeline);
  if (!ols) return null;

  const last = timeline[timeline.length - 1]!;
  const baseSlope = ols.slope;
  const adjSlope =
    baseSlope > 0 ? baseSlope * params.trafficFactor * (1 - params.interventionDamping) : baseSlope;
  const horizon = params.horizon ?? 6;
  const tCrit = 1.96;

  const points = Array.from({ length: horizon + 1 }, (_, h) => {
    const targetSeq = last.run_sequence + h;
    const baseline = Math.max(0, Math.min(100, last.size_index + baseSlope * h));
    const scenario = Math.max(0, Math.min(100, last.size_index + adjSlope * h));
    const piHalf = ols.statisticalInterval
      ? tCrit *
        ols.residualStd *
        Math.sqrt(1 + 1 / ols.n + Math.pow(targetSeq - ols.xMean, 2) / ols.sxx)
      : 2.5 + h * 1.1;
    return {
      h,
      baseline,
      scenario,
      low: Math.max(0, scenario - piHalf),
      high: Math.min(100, scenario + piHalf),
      scheduled: h > 0 && h % params.inspectionFreq === 0,
    };
  });

  const alreadyAtThreshold = last.size_index >= params.thresholdIdx;
  const trueCross = alreadyAtThreshold
    ? 0
    : (points.find((p) => p.h > 0 && p.scenario >= params.thresholdIdx)?.h ?? null);
  const scheduledCycles = points.filter((p) => p.scheduled).map((p) => `+${p.h}c`);
  const obsCross =
    trueCross === null
      ? null
      : trueCross === 0
        ? 0
        : (points.find((p) => p.scheduled && p.h >= trueCross)?.h ?? null);
  const detectionDelay =
    trueCross !== null && obsCross !== null ? Math.max(0, obsCross - trueCross) : null;
  const inspectionsPer6 = scheduledCycles.length;
  const resourcePct = Math.round((inspectionsPer6 / horizon) * 100);

  return {
    ols,
    baseSlope,
    adjSlope,
    alreadyAtThreshold,
    trueCross,
    obsCross,
    detectionDelay,
    scheduledCycles,
    inspectionsPer6,
    resourcePct,
    points,
  };
}
