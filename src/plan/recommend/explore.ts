import { daysBetween } from '@/metrics/dates';
import type { Intensity } from '../library/classify';
import { durationBucket } from '../library/classify';
import type { Template } from '../library/library';
import { levelRank, type Ceiling } from './ceiling';
import { isIndoor, isOutdoor } from '../library/sport';
import type { SessionPhase } from './phases';

/** A session the user has not necessarily done: one "new" idea offered per day. */
export interface ExploreEntry {
  key: string;
  family: string;
  kind: string;
  intensity: Intensity;
  durationS: number;
  label: string;
  why: string;
  /** Warm-up, main, cool-down in order. Always shown on the card; durations sum to `durationS`. */
  phases: readonly SessionPhase[];
  /**
   * Low-impact: safe on a Low-Impact Flush day (no running). Only `walk-brisk` and `strength-core`
   * set this. On a flush day `pickExplore` narrows to these when any fits.
   */
  flush?: boolean;
}

/** Window in days (today included) in which a family+intensity counts as "recently done". */
export const EXPLORE_RECENT_DAYS = 90;

/** Built-in ideas, in a fixed order. Every intensity here is a starting point, not a prescription. */
export const EXPLORE_CATALOG: readonly ExploreEntry[] = [
  {
    key: 'run-strides',
    family: 'run',
    kind: 'strides',
    intensity: 'easy',
    durationS: 30 * 60,
    label: 'Easy run with strides',
    why: 'Short relaxed accelerations keep leg speed without much load.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy jog' },
      {
        part: 'main',
        durationS: 15 * 60,
        detail: 'Easy run with 6x20 s strides, walk back between',
      },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Easy jog to a walk' },
    ],
  },
  {
    key: 'run-hills',
    family: 'run',
    kind: 'hills',
    intensity: 'hard',
    durationS: 40 * 60,
    label: 'Hill repeats',
    why: 'Short uphill efforts build strength and power.',
    phases: [
      { part: 'warmup', durationS: 12 * 60, detail: 'Easy jog and drills' },
      { part: 'main', durationS: 18 * 60, detail: '6-8x60 s hard uphill, jog down to recover' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy jog on the flat' },
    ],
  },
  {
    key: 'run-long-easy',
    family: 'run',
    kind: 'long easy',
    intensity: 'easy',
    durationS: 60 * 60,
    label: 'Long easy run',
    why: 'Steady aerobic time at a conversational pace.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy jog, build to conversational' },
      { part: 'main', durationS: 45 * 60, detail: 'Steady conversational pace' },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Walk' },
    ],
  },
  {
    key: 'run-tempo',
    family: 'run',
    kind: 'tempo',
    intensity: 'moderate',
    durationS: 45 * 60,
    label: 'Tempo run',
    why: 'Comfortably hard pace for a sustained block.',
    phases: [
      { part: 'warmup', durationS: 12 * 60, detail: 'Easy jog with 3 strides' },
      { part: 'main', durationS: 20 * 60, detail: 'Comfortably hard, steady pace' },
      { part: 'cooldown', durationS: 13 * 60, detail: 'Easy jog' },
    ],
  },
  {
    key: 'swim-drills',
    family: 'swim',
    kind: 'drills',
    intensity: 'easy',
    durationS: 35 * 60,
    label: 'Technique drills',
    why: 'Focus on stroke form at low effort.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy mixed strokes' },
      { part: 'main', durationS: 20 * 60, detail: 'Catch-up and side-kick drills, rest as needed' },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-pull',
    family: 'swim',
    kind: 'pull set',
    intensity: 'moderate',
    durationS: 40 * 60,
    label: 'Pull set',
    why: 'Upper-body and catch work with a steady effort.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy freestyle' },
      { part: 'main', durationS: 25 * 60, detail: 'Pull buoy freestyle at a steady effort' },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-css',
    family: 'swim',
    kind: 'CSS intervals',
    intensity: 'hard',
    durationS: 45 * 60,
    label: 'Threshold intervals',
    why: 'Repeated efforts near threshold pace.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy freestyle with a few build lengths' },
      { part: 'main', durationS: 25 * 60, detail: '8x100 m at threshold pace, 15 s rest' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'swim-free',
    family: 'swim',
    kind: 'freestyle and backstroke',
    intensity: 'moderate',
    durationS: 45 * 60,
    label: 'Pool swim (Natação Livre)',
    why: 'The water takes the load off the joints.',
    phases: [
      { part: 'warmup', durationS: 8 * 60, detail: 'Easy backstroke and freestyle' },
      {
        part: 'main',
        durationS: 30 * 60,
        detail: 'Freestyle and backstroke, 1,000-1,400 m in total, zero breaststroke kick',
      },
      { part: 'cooldown', durationS: 7 * 60, detail: 'Easy backstroke' },
    ],
  },
  {
    key: 'ride-cadence',
    family: 'ride',
    kind: 'cadence drills',
    intensity: 'easy',
    durationS: 45 * 60,
    label: 'Cadence drills',
    why: 'Higher cadence at easy resistance, good for form.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy spin' },
      {
        part: 'main',
        durationS: 25 * 60,
        detail: '5x3 min at 100+ rpm, light gear, 2 min easy between',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'ride-sweet-spot',
    family: 'ride',
    kind: 'sweet spot',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Sweet spot ride',
    why: 'Just below threshold, sustainable for a long block.',
    phases: [
      { part: 'warmup', durationS: 15 * 60, detail: 'Easy spin, build gradually' },
      {
        part: 'main',
        durationS: 35 * 60,
        detail: '2x15 min just below threshold, 5 min easy between',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'ride-vo2',
    family: 'ride',
    kind: 'vo2 intervals',
    intensity: 'hard',
    durationS: 50 * 60,
    label: 'VO2 intervals',
    why: 'Short hard efforts with full recovery between.',
    phases: [
      { part: 'warmup', durationS: 15 * 60, detail: 'Easy spin with 3 short openers' },
      { part: 'main', durationS: 25 * 60, detail: '5x3 min hard, 2 min easy spin between' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy spin' },
    ],
  },
  {
    key: 'strength-full-body',
    family: 'strength',
    kind: 'full body',
    intensity: 'moderate',
    durationS: 50 * 60,
    label: 'Full-body strength',
    why: 'Compound lifts across the main muscle groups.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Mobility and light warm-up sets' },
      { part: 'main', durationS: 35 * 60, detail: 'Compound lifts, 3x8 each, 2 reps in reserve' },
      { part: 'cooldown', durationS: 5 * 60, detail: 'Easy stretching' },
    ],
  },
  {
    key: 'strength-core',
    family: 'strength',
    kind: 'core and push-ups',
    intensity: 'easy',
    durationS: 20 * 60,
    label: 'Core, push-ups and 90/90 unload',
    why: 'Trunk and upper-body work with no impact, then a floor unload.',
    flush: true,
    phases: [
      { part: 'warmup', durationS: 3 * 60, detail: '4x15 s stomach vacuums' },
      {
        part: 'main',
        durationS: 7 * 60,
        detail: '3x10 slow dead bugs, 3 sets of push-ups stopping 2 reps short of failure',
      },
      { part: 'cooldown', durationS: 10 * 60, detail: '90/90 floor decompression' },
    ],
  },
  {
    key: 'mobility-flow',
    family: 'mobility',
    kind: 'mobility flow',
    intensity: 'easy',
    durationS: 20 * 60,
    label: 'Mobility flow',
    why: 'Gentle range-of-motion work for recovery.',
    phases: [
      { part: 'warmup', durationS: 5 * 60, detail: 'Joint circles, head to toe' },
      { part: 'main', durationS: 12 * 60, detail: 'Slow flow through hips, spine and shoulders' },
      { part: 'cooldown', durationS: 3 * 60, detail: 'Easy breathing lying down' },
    ],
  },
  {
    key: 'mobility-breath',
    family: 'mobility',
    kind: 'breathwork',
    intensity: 'easy',
    durationS: 15 * 60,
    label: 'Breathwork',
    why: 'Slow breathing to settle the nervous system.',
    phases: [
      { part: 'warmup', durationS: 2 * 60, detail: 'Settle in, natural breathing' },
      { part: 'main', durationS: 10 * 60, detail: 'Slow breathing, longer exhale than inhale' },
      { part: 'cooldown', durationS: 3 * 60, detail: 'Sit quietly' },
    ],
  },
  {
    key: 'walk-brisk',
    family: 'walk',
    kind: 'zone 2 walk',
    intensity: 'easy',
    durationS: 40 * 60,
    label: 'Zone 2 brisk walk',
    why: 'Low-impact aerobic time at an easy heart rate.',
    flush: true,
    phases: [
      { part: 'warmup', durationS: 5 * 60, detail: 'Easy walk, build to HR 108 bpm' },
      {
        part: 'main',
        durationS: 27 * 60,
        detail: 'Flat route at HR 108-118 bpm, cadence under 145 spm',
      },
      { part: 'cooldown', durationS: 8 * 60, detail: '90/90 floor decompression' },
    ],
  },
  {
    key: 'walk-hills',
    family: 'walk',
    kind: 'hill walk',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Hill walk',
    why: 'Uphill walking adds effort without impact.',
    phases: [
      { part: 'warmup', durationS: 10 * 60, detail: 'Easy walk on the flat' },
      { part: 'main', durationS: 40 * 60, detail: 'Steady uphill walking, easy on the way down' },
      { part: 'cooldown', durationS: 10 * 60, detail: 'Easy walk on the flat' },
    ],
  },
];

/** Facts about past activities that `pickExplore` needs. Built from typed rows by the loader. */
export interface RecentFact {
  family: string;
  intensity: Intensity | null;
  date: string;
}

/** Small deterministic string hash (FNV-1a, 32-bit). Same input, same output on every run. */
export function hashDay(day: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < day.length; i++) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function fitsCeiling(entry: ExploreEntry, ceiling: Ceiling): boolean {
  if (ceiling.max === 'rest') return entry.family === 'mobility' && entry.intensity === 'easy';
  return levelRank(entry.intensity) <= levelRank(ceiling.max);
}

function isNew(
  entry: ExploreEntry,
  library: readonly Template[],
  recent: readonly RecentFact[],
  today: string
): boolean {
  const inLibrary = library.some(
    (t) =>
      t.family === entry.family &&
      t.intensity === entry.intensity &&
      t.bucket === durationBucket(entry.durationS)
  );
  if (inLibrary) return false;
  return !recent.some(
    (r) =>
      r.family === entry.family &&
      r.intensity === entry.intensity &&
      daysBetween(r.date, today) >= 0 &&
      daysBetween(r.date, today) < EXPLORE_RECENT_DAYS
  );
}

/** The lowest-intensity mobility entry, shortest first. Used when nothing else fits. */
function mobilityFallback(catalog: readonly ExploreEntry[]): ExploreEntry {
  const mobility = catalog
    .filter((e) => e.family === 'mobility')
    .sort(
      (a, b) =>
        levelRank(a.intensity) - levelRank(b.intensity) ||
        a.durationS - b.durationS ||
        a.key.localeCompare(b.key)
    );
  const first = mobility.at(0);
  if (!first) throw new RangeError('EXPLORE_CATALOG needs at least one mobility entry');
  return first;
}

/**
 * Picks exactly one "new" option for `today`. Deterministic: the same inputs always give the same
 * entry. Never returns an entry above the ceiling. Order of steps:
 * 1. ceiling fit; on a Low-Impact Flush day runs are dropped (empty falls back to mobility);
 * 2. weather preference (soft, used only if one fits);
 * 3. on a flush day, narrow to `flush` entries when any remain (after weather, so a wet flush day
 *    gets core, not walk);
 * 4. new entries (not in the library, not done recently);
 * 5. families the user already does;
 * 6. the hash of `today` chooses.
 */
export function pickExplore(
  catalog: readonly ExploreEntry[],
  library: readonly Template[],
  ceiling: Ceiling,
  recent: readonly RecentFact[],
  today: string,
  prefer: 'indoor' | 'outdoor' | null = null
): ExploreEntry {
  const sorted = [...catalog].sort((a, b) => a.key.localeCompare(b.key));
  const fit = sorted.filter(
    (e) => fitsCeiling(e, ceiling) && !(ceiling.impactFlush && e.family === 'run')
  );
  if (fit.length === 0) return mobilityFallback(catalog);

  const weatherFit =
    prefer === null
      ? fit
      : fit.filter((e) => (prefer === 'indoor' ? isIndoor(e.family) : isOutdoor(e.family)));
  const weatherBase = weatherFit.length > 0 ? weatherFit : fit;
  const flushFit = weatherBase.filter((e) => e.flush === true);
  const base = ceiling.impactFlush && flushFit.length > 0 ? flushFit : weatherBase;

  const fresh = base.filter((e) => isNew(e, library, recent, today));
  const pool = fresh.length > 0 ? fresh : base;

  const known = new Set<string>([...library.map((t) => t.family), ...recent.map((r) => r.family)]);
  const familiar = pool.filter((e) => known.has(e.family));
  const candidates = familiar.length > 0 ? familiar : pool;

  const index = hashDay(today) % candidates.length;
  return candidates[index];
}
