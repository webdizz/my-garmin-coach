import type { ActivityRow } from '@/db/schema';
import { addDays, parseDay } from '@/db/repos/day';
import { classifyIntensity, durationBucket, type DurationBucket, type Intensity } from './classify';
import { sportFamily } from './sport';

/** Templates seen fewer times than this are dropped. */
const MIN_TEMPLATE_COUNT = 2;

/** Look-back window for templates, in days, ending at `asOf` (inclusive). */
const LIBRARY_WINDOW_DAYS = 365;

export interface Template {
  /** Stable key: `family|intensity|bucket|teLabel`. `teLabel` is `-` when absent. */
  key: string;
  family: string;
  intensity: Intensity;
  bucket: DurationBucket;
  teLabel: string | null;
  count: number;
  /** Most recent local day (YYYY-MM-DD) with a session in this template. */
  lastDone: string;
  medianDurationS: number;
  medianDistanceM: number | null;
  medianAvgHr: number | null;
  medianTrainingLoad: number | null;
  /** Up to 3 most recent activity ids, for citations. */
  sampleActivityIds: string[];
}

/** Median of the non-null values, or null when there are none. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  // Stryker disable next-line MethodExpression: values is always a fresh array from medianOf, so the copy is unobservable
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function medianOf(rows: ActivityRow[], pick: (r: ActivityRow) => number | null): number | null {
  return median(rows.map(pick).filter((v): v is number => v !== null));
}

/** Intensity of one activity row from its zones or training effect. `null` when neither exists. */
export function intensityOfRow(a: ActivityRow): Intensity | null {
  return classifyIntensity({
    zones: { z1: a.hrZone1S, z2: a.hrZone2S, z3: a.hrZone3S, z4: a.hrZone4S, z5: a.hrZone5S },
    teAerobic: a.teAerobic,
    teAnaerobic: a.teAnaerobic,
  });
}

/** Up to three newest activity ids in a group, for citations. */
function sampleIds(rows: ActivityRow[]): string[] {
  // Stryker disable next-line StringLiteral: every row has a date (filtered above), so the fallback is unreachable
  const newestFirst = [...rows].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  return newestFirst.slice(0, 3).map((r) => r.garminId);
}

interface Group {
  family: string;
  intensity: Intensity;
  bucket: DurationBucket;
  teLabel: string | null;
  rows: ActivityRow[];
}

/**
 * Groups past activities into templates. Activities outside the window, after `asOf`, or without a
 * date, family, duration or intensity are skipped: a template must be fully described.
 * Output is sorted by count (desc), then key, so the order is stable.
 */
export function buildLibrary(activities: ActivityRow[], asOf: string): Template[] {
  const asOfDay = parseDay(asOf, 'asOf');
  const from = addDays(asOfDay, -(LIBRARY_WINDOW_DAYS - 1));
  const groups = new Map<string, Group>();

  for (const a of activities) {
    if (!a.date || a.date < from || a.date > asOfDay) continue;
    const family = sportFamily(a.typeKey);
    if (!family || a.durationS === null || a.durationS <= 0) continue;
    const intensity = intensityOfRow(a);
    if (intensity === null) continue;
    const bucket = durationBucket(a.durationS);
    const teLabel = a.teLabel ?? null;
    const key = `${family}|${intensity}|${bucket}|${teLabel ?? '-'}`;
    const group = groups.get(key) ?? { family, intensity, bucket, teLabel, rows: [] };
    group.rows.push(a);
    groups.set(key, group);
  }

  const templates: Template[] = [];
  for (const [key, group] of groups) {
    const { rows } = group;
    let lastDone = '';
    for (const r of rows) {
      // Stryker disable next-line ConditionalExpression,EqualityOperator: every row has a date (filtered above), and equal dates write the same value
      if (r.date && r.date > lastDone) lastDone = r.date;
    }
    templates.push({
      key,
      family: group.family,
      intensity: group.intensity,
      bucket: group.bucket,
      teLabel: group.teLabel,
      count: rows.length,
      lastDone,
      medianDurationS: medianOf(rows, (r) => r.durationS) ?? 0,
      medianDistanceM: medianOf(rows, (r) => r.distanceM),
      medianAvgHr: medianOf(rows, (r) => r.avgHr),
      medianTrainingLoad: medianOf(rows, (r) => r.trainingLoad),
      sampleActivityIds: sampleIds(rows),
    });
  }
  return templates
    .filter((t) => t.count >= MIN_TEMPLATE_COUNT)
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
