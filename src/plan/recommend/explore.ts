import { daysBetween } from '@/metrics/dates';
import type { Intensity } from '../library/classify';
import { durationBucket } from '../library/classify';
import type { Template } from '../library/library';
import { levelRank, type Ceiling } from './ceiling';
import { isIndoor, isOutdoor } from '../library/sport';

/** A session the user has not necessarily done: one "new" idea offered per day. */
export interface ExploreEntry {
  key: string;
  family: string;
  kind: string;
  intensity: Intensity;
  durationS: number;
  label: string;
  why: string;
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
  },
  {
    key: 'run-hills',
    family: 'run',
    kind: 'hills',
    intensity: 'hard',
    durationS: 40 * 60,
    label: 'Hill repeats',
    why: 'Short uphill efforts build strength and power.',
  },
  {
    key: 'run-long-easy',
    family: 'run',
    kind: 'long easy',
    intensity: 'easy',
    durationS: 60 * 60,
    label: 'Long easy run',
    why: 'Steady aerobic time at a conversational pace.',
  },
  {
    key: 'run-tempo',
    family: 'run',
    kind: 'tempo',
    intensity: 'moderate',
    durationS: 45 * 60,
    label: 'Tempo run',
    why: 'Comfortably hard pace for a sustained block.',
  },
  {
    key: 'swim-drills',
    family: 'swim',
    kind: 'drills',
    intensity: 'easy',
    durationS: 35 * 60,
    label: 'Technique drills',
    why: 'Focus on stroke form at low effort.',
  },
  {
    key: 'swim-pull',
    family: 'swim',
    kind: 'pull set',
    intensity: 'moderate',
    durationS: 40 * 60,
    label: 'Pull set',
    why: 'Upper-body and catch work with a steady effort.',
  },
  {
    key: 'swim-css',
    family: 'swim',
    kind: 'CSS intervals',
    intensity: 'hard',
    durationS: 45 * 60,
    label: 'Threshold intervals',
    why: 'Repeated efforts near threshold pace.',
  },
  {
    key: 'ride-cadence',
    family: 'ride',
    kind: 'cadence drills',
    intensity: 'easy',
    durationS: 45 * 60,
    label: 'Cadence drills',
    why: 'Higher cadence at easy resistance, good for form.',
  },
  {
    key: 'ride-sweet-spot',
    family: 'ride',
    kind: 'sweet spot',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Sweet spot ride',
    why: 'Just below threshold, sustainable for a long block.',
  },
  {
    key: 'ride-vo2',
    family: 'ride',
    kind: 'vo2 intervals',
    intensity: 'hard',
    durationS: 50 * 60,
    label: 'VO2 intervals',
    why: 'Short hard efforts with full recovery between.',
  },
  {
    key: 'strength-full-body',
    family: 'strength',
    kind: 'full body',
    intensity: 'moderate',
    durationS: 50 * 60,
    label: 'Full-body strength',
    why: 'Compound lifts across the main muscle groups.',
  },
  {
    key: 'strength-core',
    family: 'strength',
    kind: 'core',
    intensity: 'easy',
    durationS: 25 * 60,
    label: 'Core session',
    why: 'Trunk work at low load.',
  },
  {
    key: 'mobility-flow',
    family: 'mobility',
    kind: 'mobility flow',
    intensity: 'easy',
    durationS: 20 * 60,
    label: 'Mobility flow',
    why: 'Gentle range-of-motion work for recovery.',
  },
  {
    key: 'mobility-breath',
    family: 'mobility',
    kind: 'breathwork',
    intensity: 'easy',
    durationS: 15 * 60,
    label: 'Breathwork',
    why: 'Slow breathing to settle the nervous system.',
  },
  {
    key: 'walk-brisk',
    family: 'walk',
    kind: 'brisk walk',
    intensity: 'easy',
    durationS: 40 * 60,
    label: 'Brisk walk',
    why: 'Low-impact time on your feet.',
  },
  {
    key: 'walk-hills',
    family: 'walk',
    kind: 'hill walk',
    intensity: 'moderate',
    durationS: 60 * 60,
    label: 'Hill walk',
    why: 'Uphill walking adds effort without impact.',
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
 * entry. Never returns an entry above the ceiling. Preference: entries matching the weather
 * preference (soft, used only if one fits); then new entries; then families the user already does;
 * then the hash of `today` chooses.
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
  const fit = sorted.filter((e) => fitsCeiling(e, ceiling));
  if (fit.length === 0) return mobilityFallback(catalog);

  const weatherFit =
    prefer === null
      ? fit
      : fit.filter((e) => (prefer === 'indoor' ? isIndoor(e.family) : isOutdoor(e.family)));
  const base = weatherFit.length > 0 ? weatherFit : fit;

  const fresh = base.filter((e) => isNew(e, library, recent, today));
  const pool = fresh.length > 0 ? fresh : base;

  const known = new Set<string>([...library.map((t) => t.family), ...recent.map((r) => r.family)]);
  const familiar = pool.filter((e) => known.has(e.family));
  const candidates = familiar.length > 0 ? familiar : pool;

  const index = hashDay(today) % candidates.length;
  return candidates[index];
}
