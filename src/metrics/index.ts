/**
 * Metrics (GC-12): baselines, training load, readiness and watch signals, computed from plain
 * daily series. Pure functions: no database, Garmin or UI imports. `asOf` is always passed in.
 */
import { baseline } from './baselines';
import { readiness } from './readiness';
import { signals } from './signals';
import { trainingLoad } from './load';
import type { MetricsInput, MetricsResult } from './types';

export function computeMetrics(input: MetricsInput): MetricsResult {
  const load = trainingLoad(input.activities, input.asOf);
  return {
    baselines: {
      hrv: baseline(input.hrv, input.asOf),
      rhr: baseline(input.rhr, input.asOf),
      sleep: baseline(input.sleep, input.asOf),
    },
    load,
    readiness: readiness({
      asOf: input.asOf,
      hrv: input.hrv,
      rhr: input.rhr,
      sleep: input.sleep,
      sleepScore: input.sleepScore,
      load,
    }),
    signals: signals({
      asOf: input.asOf,
      hrv: input.hrv,
      rhr: input.rhr,
      sleep: input.sleep,
      loadRatio: load.ratio,
      loadEvidence: load.evidence,
    }),
  };
}

export type * from './types';
