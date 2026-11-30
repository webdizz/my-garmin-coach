import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import { daysBetween } from '@/metrics/dates';
import type { Evidence, LoadResult, ReadinessResult, Signal } from '@/metrics/types';
import type { Intensity } from '../library/classify';

/**
 * Constants for the intensity ceiling (GC-39). Starting values, to be tuned on real data.
 * Tests pin these values, so change them here only.
 */
export const CEILING_CONFIG = {
  /** A hard session on today or yesterday caps intensity at moderate. 48 h in whole local days. */
  hardLookbackDays: 1,
  /** Easy/rest duration cap when the user has no easy history yet. */
  defaultEasyDurationS: 45 * 60,
  clinicianHint: 'If this continues past a week, talk to a clinician.',
} as const;

export type Level = 'rest' | Intensity;

const RANK: Readonly<Record<Level, number>> = { rest: 0, easy: 1, moderate: 2, hard: 3 };

/** One recent session, already classified. `intensity` is `null` when it could not be classified. */
export interface RecentSession {
  date: string;
  intensity: Intensity | null;
}

export interface CeilingInput {
  asOf: string;
  readiness: ReadinessResult;
  signals: Signal[];
  load: LoadResult;
  recent: RecentSession[];
  /** The user's median duration of easy sessions, in seconds. `null` when there is no easy history. */
  medianEasyDurationS: number | null;
}

export interface Ceiling {
  max: Level;
  maxDurationS: number | null;
  /** Short human reasons, one per rule that lowered the ceiling. */
  causes: string[];
  /** The numbers behind every rule that applied. */
  reasons: Evidence[];
  /** Set when an alert signal is active: the informational note plus a clinician hint. */
  note?: string;
  alert: boolean;
}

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

/** Lowers `current` to `cap` when `cap` is lower. Never raises. */
function lower(current: Level, cap: Level): Level {
  return RANK[cap] < RANK[current] ? cap : current;
}

/** One step down the scale. `rest` and `easy` stay where they are: a watch signal never forces rest. */
function stepDown(level: Level): Level {
  if (level === 'hard') return 'moderate';
  if (level === 'moderate') return 'easy';
  return level;
}

function readinessCap(
  readiness: ReadinessResult,
  asOf: string
): { cap: Level; cause: string; evidence: Evidence[] } {
  if (readiness.score === null) {
    const n = readiness.components.length;
    return {
      cap: 'moderate',
      cause: 'not enough data for readiness',
      evidence: [ev('readiness_components', asOf, asOf, n, 'components', n)],
    };
  }
  const evidence = [ev('readiness_score', asOf, asOf, readiness.score, 'score', 1)];
  switch (readiness.label) {
    case 'ready':
      return { cap: 'hard', cause: '', evidence };
    case 'good to train':
      return { cap: 'moderate', cause: 'readiness good to train', evidence };
    case 'take it easy':
      return { cap: 'easy', cause: 'readiness take it easy', evidence };
    default:
      return { cap: 'rest', cause: 'readiness rest', evidence };
  }
}

/**
 * Intensity ceiling from health state and recent load. Pure: no clock, no database.
 * Every rule can only lower the result; the final ceiling is the lowest cap of all rules.
 */
export function ceilingFor(input: CeilingInput): Ceiling {
  const { asOf } = input;
  let max: Level = 'hard';
  const causes: string[] = [];
  const reasons: Evidence[] = [];

  const readi = readinessCap(input.readiness, asOf);
  max = lower(max, readi.cap);
  if (readi.cause) causes.push(readi.cause);
  reasons.push(...readi.evidence);

  const alerts = input.signals.filter((s) => s.severity === 'alert');
  const watches = input.signals.filter((s) => s.severity === 'watch');
  const alert = alerts.length > 0;
  if (alert) {
    max = lower(max, 'easy');
    causes.push('health alert signal');
    for (const s of alerts) reasons.push(...s.evidence);
  }
  if (watches.length > 0) {
    const stepped = stepDown(max);
    if (stepped !== max) causes.push('health watch signal');
    max = stepped;
    for (const s of watches) reasons.push(...s.evidence);
  }

  if (input.load.band === 'very_high') {
    max = lower(max, 'easy');
    causes.push('training load very high');
    reasons.push(...input.load.evidence);
  } else if (input.load.band === 'high') {
    max = lower(max, 'moderate');
    causes.push('training load high');
    reasons.push(...input.load.evidence);
  }

  const hardRecent = input.recent.filter(
    (r) =>
      r.intensity === 'hard' &&
      daysBetween(r.date, asOf) <= CEILING_CONFIG.hardLookbackDays &&
      daysBetween(r.date, asOf) >= 0
  );
  if (hardRecent.length > 0) {
    max = lower(max, 'moderate');
    causes.push('hard session in the last 48 h');
    const latest = hardRecent.reduce((a, b) => (a.date >= b.date ? a : b));
    reasons.push(
      ev(
        'days_since_hard_session',
        latest.date,
        asOf,
        daysBetween(latest.date, asOf),
        'days',
        hardRecent.length
      )
    );
  }

  let maxDurationS: number | null = null;
  if (max === 'rest' || max === 'easy') {
    maxDurationS = input.medianEasyDurationS ?? CEILING_CONFIG.defaultEasyDurationS;
  }

  const result: Ceiling = { max, maxDurationS, causes, reasons, alert };
  if (alert) result.note = `${INFORMATIONAL_NOTE} ${CEILING_CONFIG.clinicianHint}`;
  return result;
}

/** Numeric rank of a level, for comparisons elsewhere in the recommend module. */
export function levelRank(level: Level): number {
  return RANK[level];
}
