import 'server-only';
import { getDb } from '@/db';
import { addDays, mondayOf } from '@/db/repos/day';
import { seriesRepo } from '@/db/repos/series';
import { restingHrBand, type RestingHrBand } from '@/metrics/baselines';
import { grainFor } from './ranges';
import { windowFor } from './window';

const LOOKBACK_DAYS = 7;

type RhrPoint = { date: string; value: number | null; band: RestingHrBand | null };
export type RhrLoad =
  | {
      status: 'ok';
      points: RhrPoint[];
      coverage: { withReadings: number; days: number };
    }
  | { status: 'error'; errorName: string };

/**
 * Reads the visible resting HR series at the range grain plus the daily read the 7-day band needs.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadRestingHrSeries(days: number, now: Date = new Date()): Promise<RhrLoad> {
  const { from, to } = windowFor(now, days);
  const grain = grainFor(days);
  let visible;
  let daily;
  try {
    const repo = seriesRepo(await getDb());
    [visible, daily] = await Promise.all([
      repo.restingHr(from, to, grain),
      repo.restingHr(addDays(from, -LOOKBACK_DAYS), to, 'day'),
    ]);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('Resting HR read failed:', errorName);
    return { status: 'error', errorName };
  }

  const points: RhrPoint[] = visible.map((p) => {
    const lastDay = grain === 'week' ? addDays(mondayOf(p.date), 6) : p.date;
    return {
      date: p.date,
      value: p.value,
      band: restingHrBand(daily, lastDay < to ? lastDay : to),
    };
  });
  const withReadings = daily.filter((p) => p.value !== null && p.date >= from).length;
  return { status: 'ok', points, coverage: { withReadings, days } };
}
