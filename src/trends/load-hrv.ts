import 'server-only';
import { getDb } from '@/db';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { buildHrvSeries, type HrvSeries } from './hrv-series';
import { addDays, windowFor } from './window';

export type HrvLoad =
  | { status: 'ok'; series: HrvSeries & { bandReadings: number } }
  | { status: 'error'; errorName: string };

/**
 * Reads daily_metric for the window (plus the 28-day band lookback) and maps it to an HRV series.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadHrvSeries(days: number, now: Date = new Date()): Promise<HrvLoad> {
  const { from, to, readFrom } = windowFor(now, days);
  let rows;
  try {
    const db = await getDb();
    rows = await dailyMetricRepo(db).range(readFrom, to);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('HRV read failed:', errorName);
    return { status: 'error', errorName };
  }
  const bandStart = addDays(to, -27);
  const bandReadings = rows.filter((r) => r.hrvLastNight !== null && r.date >= bandStart).length;
  return { status: 'ok', series: { ...buildHrvSeries({ from, to, rows }), bandReadings } };
}
