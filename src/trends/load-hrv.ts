import 'server-only';
import { getDb } from '@/db';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { buildHrvSeries, type HrvSeries } from './hrv-series';
import { addDays, windowFor } from './window';

/** Reads daily_metric for the window (plus the 28-day band lookback) and maps it to an HRV series. */
export async function loadHrvSeries(
  days: number,
  now: Date = new Date()
): Promise<HrvSeries & { bandReadings: number }> {
  const { from, to, readFrom } = windowFor(now, days);
  const db = await getDb();
  const rows = await dailyMetricRepo(db).range(readFrom, to);
  const bandStart = addDays(to, -27);
  const bandReadings = rows.filter((r) => r.hrvLastNight !== null && r.date >= bandStart).length;
  return { ...buildHrvSeries({ from, to, rows }), bandReadings };
}
