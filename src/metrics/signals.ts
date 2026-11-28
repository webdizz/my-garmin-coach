import { baseline, deviation, mean, pointsOn } from './baselines';
import { lastDays } from './dates';
import type { DailyPoint, Evidence, Signal } from './types';

/** Constants for the watch-signal rules. Change here only; tests pin these values. */
export const SIGNAL_CONFIG = {
  rhrUpBpm: 3,
  rhrUpWindowDays: 5,
  rhrUpMinDays: 3,
  hrvDownPercent: 10,
  hrvDownMinConsecutive: 3,
  loadSpikeRatio: 1.5,
  sleepShortHours: 6,
  sleepShortNights: 3,
} as const;

/** Shown with every signal and on the Today screen. Exported so the UI renders it, never retypes it. */
export const INFORMATIONAL_NOTE =
  'Informational, not medical advice. If this continues past a week or you feel unwell, see a clinician.';

function ev(
  metric: string,
  from: string,
  to: string,
  value: number,
  unit: string,
  n: number
): Evidence {
  return { metric, from, to, value, unit, n };
}

/**
 * Resting HR (bpm) at least `rhrUpBpm` above the 7-day baseline on `rhrUpMinDays` or more of the
 * last `rhrUpWindowDays` days ending at `asOf`. Days with no value are skipped, so a gap only
 * makes the signal harder to reach. The reported value is the latest day in the window that has
 * one, which is `asOf` only when `asOf` itself has a reading.
 */
function rhrUp(rhr: DailyPoint[], asOf: string): Signal | null {
  const window = lastDays(asOf, SIGNAL_CONFIG.rhrUpWindowDays);
  // Baseline is the 7 days before the judged window, so recent elevated days do not dampen it.
  const base = baseline(rhr, window[0]);
  if (!base) return null;
  const pts = pointsOn(rhr, window);
  const elevated = pts.filter(
    (p) => deviation(p.value, base.value).absolute >= SIGNAL_CONFIG.rhrUpBpm
  );
  if (elevated.length < SIGNAL_CONFIG.rhrUpMinDays) return null;
  const latest = pts[pts.length - 1];
  return {
    kind: 'rhr_up',
    severity: 'watch',
    value: latest.value,
    baseline: base.value,
    evidence: [
      ev('rhr', window[0], asOf, latest.value, 'bpm', pts.length),
      ev('rhr_baseline', base.from, base.to, base.value, 'bpm', base.n),
    ],
    note: `Resting HR was at least ${SIGNAL_CONFIG.rhrUpBpm} bpm above your 7-day baseline on ${elevated.length} of the last ${SIGNAL_CONFIG.rhrUpWindowDays} days. ${INFORMATIONAL_NOTE}`,
  };
}

/**
 * HRV (ms) at least `hrvDownPercent` below the 7-day baseline on EVERY one of the last
 * `hrvDownMinConsecutive` days ending at `asOf`. The window is fixed, not a searched run: one day
 * without a value in it, or one day that is not below the baseline, means no signal. The reported
 * value is the latest day in the window; the evidence cites the window mean. A zero baseline has
 * no percent deviation, so it cannot fire.
 */
function hrvDown(hrv: DailyPoint[], asOf: string): Signal | null {
  const window = lastDays(asOf, SIGNAL_CONFIG.hrvDownMinConsecutive);
  // Baseline is the 7 days before the judged window, so the low days do not dampen it.
  const base = baseline(hrv, window[0]);
  if (!base) return null;
  const pts = pointsOn(hrv, window);
  if (pts.length < SIGNAL_CONFIG.hrvDownMinConsecutive) return null;
  const allBelow = pts.every(
    (p) => (deviation(p.value, base.value).percent ?? 0) <= -SIGNAL_CONFIG.hrvDownPercent
  );
  if (!allBelow) return null;
  const latest = pts[pts.length - 1];
  return {
    kind: 'hrv_down',
    severity: 'watch',
    value: latest.value,
    baseline: base.value,
    evidence: [
      ev('hrv', window[0], asOf, mean(pts.map((p) => p.value)), 'ms', pts.length),
      ev('hrv_baseline', base.from, base.to, base.value, 'ms', base.n),
    ],
    note: `HRV was at least ${SIGNAL_CONFIG.hrvDownPercent}% under your 7-day baseline for ${SIGNAL_CONFIG.hrvDownMinConsecutive} days in a row. ${INFORMATIONAL_NOTE}`,
  };
}

function sleepShort(sleep: DailyPoint[], asOf: string): Signal | null {
  const window = lastDays(asOf, SIGNAL_CONFIG.sleepShortNights);
  const pts = pointsOn(sleep, window);
  if (pts.length < SIGNAL_CONFIG.sleepShortNights) return null;
  const hours = mean(pts.map((p) => p.value / 3600));
  if (hours >= SIGNAL_CONFIG.sleepShortHours) return null;
  return {
    kind: 'sleep_short',
    severity: 'info',
    value: hours,
    baseline: null,
    evidence: [ev('sleep_hours', window[0], asOf, hours, 'h', pts.length)],
    note: `Average sleep over the last ${SIGNAL_CONFIG.sleepShortNights} nights was under ${SIGNAL_CONFIG.sleepShortHours} h.`,
  };
}

function loadSpike(ratio: number | null, evidence: Evidence[]): Signal | null {
  if (ratio === null || ratio <= SIGNAL_CONFIG.loadSpikeRatio) return null;
  return {
    kind: 'load_spike',
    severity: 'watch',
    value: ratio,
    baseline: null,
    evidence,
    note: `Acute load is ${ratio.toFixed(2)} times your chronic load. Consider easing off. ${INFORMATIONAL_NOTE}`,
  };
}

/** Both HRV and RHR rules fire: the combined signal replaces the two single ones. */
function combine(rhr: Signal | null, hrv: Signal | null): Signal[] {
  if (rhr && hrv) {
    return [
      {
        kind: 'rhr_up_hrv_down',
        severity: 'watch',
        value: rhr.value,
        baseline: rhr.baseline,
        evidence: [...rhr.evidence, ...hrv.evidence],
        note: `Resting HR is up while HRV is down. This often reflects fatigue or poor sleep. ${INFORMATIONAL_NOTE}`,
      },
    ];
  }
  return [rhr, hrv].filter((s): s is Signal => s !== null);
}

export interface SignalInput {
  asOf: string;
  hrv: DailyPoint[];
  rhr: DailyPoint[];
  sleep: DailyPoint[];
  loadRatio: number | null;
  loadEvidence: Evidence[];
}

/** Watch-signal rules. Each signal cites the numbers it was based on. */
export function signals(input: SignalInput): Signal[] {
  const rhr = rhrUp(input.rhr, input.asOf);
  const hrv = hrvDown(input.hrv, input.asOf);
  return [
    ...combine(rhr, hrv),
    loadSpike(input.loadRatio, input.loadEvidence),
    sleepShort(input.sleep, input.asOf),
  ].filter((s): s is Signal => s !== null);
}
