import 'server-only';
import { getDb } from '@/db';
import { addDays, mondayOf } from '@/db/repos/day';
import { seriesRepo } from '@/db/repos/series';
import { bandAt, BAND_DAYS, type Band } from './hrv-band';
import type { HrvDay, HrvSeries } from './hrv-series';
import { grainFor } from './ranges';
import { windowFor } from './window';

type HrvPoint = HrvDay & { band: Band | null };
export type HrvLoad =
  | {
      status: 'ok';
      series: Omit<HrvSeries, 'days'> & { days: HrvPoint[]; bandReadings: number };
    }
  | { status: 'error'; errorName: string };

/**
 * Reads the visible HRV series at the range grain plus the daily read the 28-day band needs.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadHrvSeries(days: number, now: Date = new Date()): Promise<HrvLoad> {
  const { from, to } = windowFor(now, days);
  // Each visible point's band looks back 28 days, so the daily read starts 27 days before `from`.
  const readFrom = addDays(from, -(BAND_DAYS - 1));
  const grain = grainFor(days);
  let visible;
  let daily;
  try {
    const repo = seriesRepo(await getDb());
    [visible, daily] = await Promise.all([
      repo.hrv(from, to, grain),
      repo.hrv(readFrom, to, 'day'),
    ]);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('HRV read failed:', errorName);
    return { status: 'error', errorName };
  }

  const points: HrvPoint[] = visible.map((p) => {
    const lastDay = grain === 'week' ? addDays(mondayOf(p.date), 6) : p.date;
    return { date: p.date, value: p.value, band: bandAt(daily, lastDay < to ? lastDay : to) };
  });

  const inRange = daily.filter((p) => p.date >= from);
  const withReadings = inRange.filter((p) => p.value !== null).length;
  let latest: HrvSeries['latest'] = null;
  for (let i = inRange.length - 1; i >= 0; i--) {
    const v = inRange[i].value;
    if (v !== null) {
      latest = { date: inRange[i].date, value: v };
      break;
    }
  }
  const bandStart = addDays(to, -(BAND_DAYS - 1));
  const bandReadings = daily.filter((p) => p.value !== null && p.date >= bandStart).length;

  return {
    status: 'ok',
    series: {
      days: points,
      coverage: { withReadings, days },
      band: bandAt(daily, to),
      latest,
      bandReadings,
    },
  };
}
