/**
 * Shared series bucketing for trend reads and plan aggregates.
 *
 * Null rules:
 * - Rows with `date === null` are dropped.
 * - Rows outside the `from`..`to` range are dropped (partial first and last buckets count in-range rows only).
 * - A null `value` adds nothing to a sum or a mean.
 * - A bucket with no non-null value is `null`, never `0`.
 * - `last` picks the non-null value with the greatest date in the bucket.
 *
 * Week buckets key by `mondayOf(date)`. Output is ascending and covers every bucket from the
 * first key (`mondayOf(from)` for week, `from` for day) to the last key (`mondayOf(to)` or `to`).
 */
import { addDays, mondayOf, parseDay } from './day';

export type Grain = 'day' | 'week';
export type Agg = 'mean' | 'sum' | 'last';
export type Point = { date: string; value: number | null };

type Entry = { date: string; value: number };

function keyOf(day: string, grain: Grain): string {
  return grain === 'week' ? mondayOf(day) : day;
}

function aggregate(entries: Entry[], agg: Agg): number | null {
  if (entries.length === 0) return null;
  if (agg === 'last') {
    return entries.reduce((latest, e) => (e.date > latest.date ? e : latest)).value;
  }
  const total = entries.reduce((sum, e) => sum + e.value, 0);
  return agg === 'sum' ? total : total / entries.length;
}

export function bucketSeries(
  from: string,
  to: string,
  grain: Grain,
  rows: ReadonlyArray<{ date: string | null; value: number | null }>,
  agg: Agg
): Point[] {
  const start = parseDay(from, 'from');
  const end = parseDay(to, 'to');
  const groups = new Map<string, Entry[]>();

  for (const row of rows) {
    if (row.date === null || row.value === null) continue;
    const day = parseDay(row.date);
    if (day < start || day > end) continue;
    const key = keyOf(day, grain);
    const bucket = groups.get(key);
    const entry = { date: day, value: row.value };
    if (bucket) bucket.push(entry);
    else groups.set(key, [entry]);
  }

  const step = grain === 'week' ? 7 : 1;
  const last = keyOf(end, grain);
  const points: Point[] = [];
  for (let key = keyOf(start, grain); key <= last; key = addDays(key, step)) {
    points.push({ date: key, value: aggregate(groups.get(key) ?? [], agg) });
  }
  return points;
}
