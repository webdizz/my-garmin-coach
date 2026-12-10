import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import { addDays, daysBetween } from '@/metrics/dates';
import type { DailyPoint, Evidence, LoadResult, ReadinessResult, Signal } from '@/metrics/types';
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
  /**
   * Morning weight rise, in grams, that caps the ceiling at easy (GC-50). Compared against the
   * minimum of the prior `weightWindowDays` days (today excluded). A rise of exactly this value counts.
   */
  weightSpikeG: 800,
  /**
   * Length of the prior-days window, in whole days, for the weight minimum. The window is
   * `asOf-weightWindowDays` through `asOf-1`, inclusive.
   */
  weightWindowDays: 7,
  /** Minimum number of prior-window morning weights needed before the spike rule can fire. */
  weightMinReadings: 3,
  /**
   * Sleep shorter than this many seconds caps the ceiling at moderate (GC-51). Strictly below:
   * exactly this value does not fire. 19800 s is 5h30m.
   */
  sleepShortS: 19800,
  /**
   * Garmin `sleepAlignment.status` value that marks the sleep window as late (GC-51). This is the
   * payload value from GC-47, not the localised UI label.
   */
  sleepLateStatus: 'BEHIND',
  /** Max session duration, in seconds, while the sleep gate is active (GC-51). */
  sleepMaxDurationS: 45 * 60,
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

/** Last night's sleep, from the `sleep_night` row dated `asOf`. Missing data means no cap. */
export interface LastNightSleep {
  /** Total sleep in seconds. `null` or `0` means no data (Garmin returns empty fields when none). */
  sleepSeconds: number | null;
  /** Garmin `sleepAlignment.status`, e.g. `ALIGNED` or `BEHIND`. `null` when unknown. */
  alignmentStatus: string | null;
}

export interface CeilingInput {
  asOf: string;
  readiness: ReadinessResult;
  signals: Signal[];
  load: LoadResult;
  recent: RecentSession[];
  /** The user's median duration of easy sessions, in seconds. `null` when there is no easy history. */
  medianEasyDurationS: number | null;
  /**
   * Morning weights in grams, any order. Optional so existing callers are unaffected.
   * Today's value is compared with the minimum of the prior 7 days (GC-50).
   */
  morningWeights?: DailyPoint[];
  /** Last night's sleep (GC-51). Optional; `null` or missing means no sleep cap. */
  lastNight?: LastNightSleep | null;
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
  // Stryker disable next-line EqualityOperator: ranks are unique per level, so on a tie cap and current are the same level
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
 * Sleep gate (GC-51). `short` is the sleep in seconds when it is positive and below `sleepShortS`,
 * else `null`. `late` is true when the alignment status is exactly `sleepLateStatus`.
 */
function sleepGate(lastNight: LastNightSleep | null | undefined): {
  short: number | null;
  late: boolean;
} {
  const seconds = lastNight?.sleepSeconds ?? null;
  const short =
    seconds !== null && seconds > 0 && seconds < CEILING_CONFIG.sleepShortS ? seconds : null;
  const late = lastNight?.alignmentStatus === CEILING_CONFIG.sleepLateStatus;
  return { short, late };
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
    // Stryker disable next-line EqualityOperator: a tie means the same date, so either entry gives the same evidence
    const latest = hardDays.reduce((a, b) => (a.ago <= b.ago ? a : b));
    const within24h = latest.ago <= CEILING_CONFIG.hardEasyDays;
    max = lower(max, within24h ? 'easy' : 'moderate');
    causes.push(within24h ? 'hard session in the last 24 h' : 'hard session in the last 48 h');
    reasons.push(
      ev('days_since_hard_session', latest.date, asOf, latest.ago, 'days', hardDays.length)
    );
  }

  const streakFlush = impactStreak(input.recent, asOf) >= CEILING_CONFIG.impactStreakDays;
  if (streakFlush) {
    max = lower(max, 'easy');
    causes.push(`${CEILING_CONFIG.impactStreakDays} consecutive impact days`);
  }

  const spike = weightSpike(input.morningWeights ?? [], asOf);
  if (spike) {
    const { from, to } = weightWindow(asOf);
    max = lower(max, 'easy');
    causes.push('weight spike vs 7-day minimum');
    reasons.push(
      ev('weight_morning', asOf, asOf, spike.todayG / 1000, 'kg', 1),
      ev('weight_7d_min', from, to, spike.minG / 1000, 'kg', spike.n)
    );
  }
  const impactFlush = streakFlush || spike !== null;

  const sleep = sleepGate(input.lastNight);
  const sleepFired = sleep.short !== null || sleep.late;
  if (sleepFired) {
    max = lower(max, 'moderate');
    if (sleep.short !== null) {
      causes.push('short sleep last night');
      reasons.push(ev('sleep_last_night', asOf, asOf, sleep.short / 3600, 'h', 1));
    }
    if (sleep.late) {
      causes.push('sleep window behind');
      reasons.push(ev('sleep_alignment_behind', asOf, asOf, 1, 'flag', 1));
    }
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
  if (sleepFired) {
    maxDurationS = Math.min(maxDurationS ?? Infinity, CEILING_CONFIG.sleepMaxDurationS);
  }

  const result: Ceiling = { max, maxDurationS, causes, reasons, alert, impactFlush };
  if (alert) result.note = `${INFORMATIONAL_NOTE} ${CEILING_CONFIG.clinicianHint}`;
  return result;
}

/** The prior-days window for the weight minimum: `asOf-weightWindowDays` through `asOf-1`. */
function weightWindow(asOf: string): { from: string; to: string } {
  return {
    from: addDays(asOf, -CEILING_CONFIG.weightWindowDays),
    to: addDays(asOf, -1),
  };
}

/**
 * Weight spike (GC-50): today's morning weight minus the minimum of the prior window, in grams.
 * `null` when today has no weight, or fewer than `weightMinReadings` prior readings exist,
 * or the rise is below `weightSpikeG`.
 */
function weightSpike(
  points: DailyPoint[],
  asOf: string
): { todayG: number; minG: number; n: number } | null {
  const today = points.find((p) => p.date === asOf)?.value;
  if (today === null || today === undefined) return null;
  const { from, to } = weightWindow(asOf);
  const prior = points
    .filter((p) => p.date >= from && p.date <= to && p.value !== null)
    .map((p) => p.value as number);
  if (prior.length < CEILING_CONFIG.weightMinReadings) return null;
  const minG = Math.min(...prior);
  if (today - minG < CEILING_CONFIG.weightSpikeG) return null;
  return { todayG: today, minG, n: prior.length };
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
