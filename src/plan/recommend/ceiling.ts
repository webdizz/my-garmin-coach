import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import { addDays, daysBetween } from '@/metrics/dates';
import type { Evidence, LoadResult, ReadinessResult, Signal } from '@/metrics/types';
import type { Intensity } from '../library/classify';

/**
 * Constants for the intensity ceiling (GC-39). Starting values, to be tuned on real data.
 * Tests pin these values, so change them here only.
 */
export const CEILING_CONFIG = {
  /** A hard session on today or yesterday (whole local days, 0 or 1) caps intensity at easy. */
  hardEasyDays: 1,
  /** Hard is allowed only when the latest hard session is at least this many days ago. */
  hardSpacingDays: 3,
  /** A run averaging more than this cadence (spm) is an impact day. */
  impactCadenceSpm: 145,
  /** This many consecutive impact days flush the ceiling to easy. */
  impactStreakDays: 3,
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
  /** Average running cadence in steps per minute. `null` when unknown or not a run. */
  cadence?: number | null;
  /** Activity family. Only `run` counts toward the impact streak. */
  kind?: 'run' | 'other';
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
  /** Set when the impact streak flushed the ceiling. Running templates must be suppressed. */
  impactFlush: boolean;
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

  const hardDays = input.recent
    .filter((r) => r.intensity === 'hard')
    .map((r) => ({ date: r.date, ago: daysBetween(r.date, asOf) }))
    .filter((r) => r.ago >= 0 && r.ago < CEILING_CONFIG.hardSpacingDays);
  if (hardDays.length > 0) {
    const latest = hardDays.reduce((a, b) => (a.ago <= b.ago ? a : b));
    const within24h = latest.ago <= CEILING_CONFIG.hardEasyDays;
    max = lower(max, within24h ? 'easy' : 'moderate');
    causes.push(within24h ? 'hard session in the last 24 h' : 'hard session in the last 48 h');
    reasons.push(
      ev('days_since_hard_session', latest.date, asOf, latest.ago, 'days', hardDays.length)
    );
  }

  const impactFlush = impactStreak(input.recent, asOf) >= CEILING_CONFIG.impactStreakDays;
  if (impactFlush) {
    max = lower(max, 'easy');
    causes.push(`${CEILING_CONFIG.impactStreakDays} consecutive impact days`);
  }

  const yesterday = addDays(asOf, -1);
  const impactYesterday = impactCadence(input.recent, yesterday);
  if (impactYesterday !== null) {
    max = lower(max, 'moderate');
    causes.push('impact day yesterday');
    reasons.push(ev('impact_cadence', yesterday, yesterday, impactYesterday, 'spm', 1));
  }

  let maxDurationS: number | null = null;
  if (max === 'rest' || max === 'easy') {
    maxDurationS = input.medianEasyDurationS ?? CEILING_CONFIG.defaultEasyDurationS;
  }

  const result: Ceiling = { max, maxDurationS, causes, reasons, alert, impactFlush };
  if (alert) result.note = `${INFORMATIONAL_NOTE} ${CEILING_CONFIG.clinicianHint}`;
  return result;
}

/**
 * Consecutive impact days (runs above the cadence threshold) ending today or yesterday.
 * A missing day breaks the streak. Sessions without cadence never count.
 */
function impactStreak(recent: RecentSession[], asOf: string): number {
  const impactDays = new Set(impactCadenceByDay(recent).keys());
  let streak = 0;
  let day = asOf;
  if (!impactDays.has(day)) day = addDays(day, -1);
  while (impactDays.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

/** Highest qualifying impact cadence on `date`, or `null` when that day is not an impact day. */
function impactCadence(recent: RecentSession[], date: string): number | null {
  return impactCadenceByDay(recent).get(date) ?? null;
}

/** Per day, the highest cadence of a run above the impact threshold. Sessions without cadence never count. */
function impactCadenceByDay(recent: RecentSession[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const r of recent) {
    if (r.kind !== 'run' || r.cadence === null || r.cadence === undefined) continue;
    if (r.cadence <= CEILING_CONFIG.impactCadenceSpm) continue;
    byDay.set(r.date, Math.max(byDay.get(r.date) ?? 0, r.cadence));
  }
  return byDay;
}

/** Numeric rank of a level, for comparisons elsewhere in the recommend module. */
export function levelRank(level: Level): number {
  return RANK[level];
}
