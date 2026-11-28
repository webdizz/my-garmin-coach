import { baseline, deviation, pointsOn } from './baselines';
import type {
  Baseline,
  DailyPoint,
  Evidence,
  LoadResult,
  ReadinessComponent,
  ReadinessLabel,
  ReadinessResult,
} from './types';

/** Tuning for the readiness score. Change numbers here only; tests pin the documented values. */
export const READINESS_CONFIG = {
  weights: { hrv: 0.35, rhr: 0.25, sleep: 0.25, load: 0.15 },
  /** HRV % deviation from baseline -> sub-score. */
  hrvCurve: [
    [-20, 0],
    [-10, 50],
    [0, 100],
  ],
  /** Resting HR bpm above baseline -> sub-score. */
  rhrCurve: [
    [0, 100],
    [5, 0],
  ],
  /** Sleep hours -> sub-score. */
  sleepCurve: [
    [5, 0],
    [7.5, 100],
  ],
  /** Acute/chronic ratio -> sub-score. */
  loadCurve: [
    [0.4, 40],
    [0.8, 100],
    [1.3, 100],
    [1.8, 0],
  ],
  minInputs: 2,
} as const;

type Curve = readonly (readonly [number, number])[];

/** Piecewise-linear lookup, clamped to the first and last point. */
export function interpolate(x: number, curve: Curve): number {
  const first = curve[0];
  const last = curve[curve.length - 1];
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  // Walk the segments as pairs, so the lookup never indexes by a computed offset.
  let lower = first;
  for (const upper of curve) {
    if (x <= upper[0]) {
      const [x0, y0] = lower;
      const [x1, y1] = upper;
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    lower = upper;
  }
  return last[1];
}

export function readinessLabel(score: number): ReadinessLabel {
  if (score >= 80) return 'ready';
  if (score >= 60) return 'good to train';
  if (score >= 40) return 'take it easy';
  return 'rest';
}

export interface ReadinessInput {
  asOf: string;
  hrv: DailyPoint[];
  rhr: DailyPoint[];
  sleep: DailyPoint[];
  sleepScore?: DailyPoint[];
  load: LoadResult;
}

/**
 * A component carrying its configured weight. `readiness` renormalises these over the inputs
 * that survived, so the weight on the returned `ReadinessComponent` is not this number.
 */
interface Draft extends Omit<ReadinessComponent, 'weight'> {
  weight: number;
}

function current(series: DailyPoint[], asOf: string): number | null {
  return pointsOn(series, [asOf])[0]?.value ?? null;
}

function evidenceOf(metric: string, asOf: string, value: number, unit: string): Evidence {
  return { metric, from: asOf, to: asOf, value, unit, n: 1 };
}

function baselineEvidence(metric: string, b: Baseline, unit: string): Evidence {
  return { metric: `${metric}_baseline`, from: b.from, to: b.to, value: b.value, unit, n: b.n };
}

function vsBaseline(series: DailyPoint[], asOf: string): { value: number; base: Baseline } | null {
  const value = current(series, asOf);
  const base = baseline(series, asOf);
  if (value === null || base === null) return null;
  return { value, base };
}

function hrvComponent(series: DailyPoint[], asOf: string): Draft | null {
  const r = vsBaseline(series, asOf);
  if (!r) return null;
  // A zero baseline has no percent deviation. Drop the input instead of scoring it as "at
  // baseline", which would hand out 100 and read as full readiness on meaningless data.
  const pct = deviation(r.value, r.base.value).percent;
  if (pct === null) return null;
  return {
    name: 'hrv',
    value: r.value,
    baseline: r.base.value,
    weight: READINESS_CONFIG.weights.hrv,
    subScore: interpolate(pct, READINESS_CONFIG.hrvCurve),
    evidence: [evidenceOf('hrv', asOf, r.value, 'ms'), baselineEvidence('hrv', r.base, 'ms')],
  };
}

function rhrComponent(series: DailyPoint[], asOf: string): Draft | null {
  const r = vsBaseline(series, asOf);
  if (!r) return null;
  const delta = deviation(r.value, r.base.value).absolute;
  return {
    name: 'rhr',
    value: r.value,
    baseline: r.base.value,
    weight: READINESS_CONFIG.weights.rhr,
    subScore: interpolate(delta, READINESS_CONFIG.rhrCurve),
    evidence: [evidenceOf('rhr', asOf, r.value, 'bpm'), baselineEvidence('rhr', r.base, 'bpm')],
  };
}

function sleepComponent(
  sleep: DailyPoint[],
  score: DailyPoint[] | undefined,
  asOf: string
): Draft | null {
  const seconds = current(sleep, asOf);
  if (seconds === null) return null;
  const hours = seconds / 3600;
  const byHours = interpolate(hours, READINESS_CONFIG.sleepCurve);
  const garmin = score ? current(score, asOf) : null;
  const evidence = [evidenceOf('sleep_hours', asOf, hours, 'h')];
  let subScore = byHours;
  if (garmin !== null) {
    subScore = (byHours + Math.min(100, Math.max(0, garmin))) / 2;
    evidence.push(evidenceOf('sleep_score', asOf, garmin, 'score'));
  }
  return {
    name: 'sleep',
    value: hours,
    baseline: null,
    weight: READINESS_CONFIG.weights.sleep,
    subScore,
    evidence,
  };
}

function loadComponent(load: LoadResult): Draft | null {
  if (load.ratio === null) return null;
  return {
    name: 'load',
    value: load.ratio,
    baseline: null,
    weight: READINESS_CONFIG.weights.load,
    subScore: interpolate(load.ratio, READINESS_CONFIG.loadCurve),
    evidence: load.evidence,
  };
}

/**
 * Weighted 0-100 readiness. Inputs that are missing drop out, and so does any input whose
 * baseline makes the comparison meaningless (an HRV baseline of 0). The remaining weights are
 * rescaled to sum to 1. With fewer than `minInputs` inputs there is no score.
 */
export function readiness(input: ReadinessInput): ReadinessResult {
  const drafts = [
    hrvComponent(input.hrv, input.asOf),
    rhrComponent(input.rhr, input.asOf),
    sleepComponent(input.sleep, input.sleepScore, input.asOf),
    loadComponent(input.load),
  ].filter((c): c is Draft => c !== null);
  const total = drafts.reduce((s, c) => s + c.weight, 0);
  const components: ReadinessComponent[] = drafts.map((c) => ({
    ...c,
    weight: c.weight / total,
  }));
  if (components.length < READINESS_CONFIG.minInputs) {
    return {
      score: null,
      label: null,
      components,
      reason: `Not enough data: ${components.length} of 4 inputs available, need ${READINESS_CONFIG.minInputs}.`,
    };
  }
  const score = Math.round(components.reduce((s, c) => s + c.subScore * c.weight, 0));
  return { score, label: readinessLabel(score), components, reason: null };
}
