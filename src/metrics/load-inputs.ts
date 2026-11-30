import type { Db } from '../db/client';
import { activityRepo } from '../db/repos/activity';
import { dailyMetricRepo, sleepNightRepo } from '../db/repos/daily-metrics';
import type { ActivityRow, DailyMetricRow, SleepNightRow } from '../db/schema';
import { addDays } from './dates';
import type { ActivityLoad, DailyPoint, MetricsInput } from './types';

/** Days loaded for the metrics: `asOf - 34` through `asOf`, which covers 28-day load and 7-day baselines. */
const HISTORY_DAYS = 35;

export interface LoadedMetricInputs {
  input: MetricsInput;
  metricRows: DailyMetricRow[];
  sleepRows: SleepNightRow[];
  activityRows: ActivityRow[];
}

/**
 * Loads the typed rows behind `computeMetrics` for the `HISTORY_DAYS` ending on `asOf`.
 * Shared by the Today screen and the Plan options so both read the same inputs.
 */
export async function loadMetricInputs(db: Db, asOf: string): Promise<LoadedMetricInputs> {
  const from = addDays(asOf, -(HISTORY_DAYS - 1));
  const [metricRows, sleepRows, activityRows] = await Promise.all([
    dailyMetricRepo(db).range(from, asOf),
    sleepNightRepo(db).range(from, asOf),
    activityRepo(db).range(from, asOf),
  ]);
  const hrv: DailyPoint[] = metricRows.map((r) => ({ date: r.date, value: r.hrvLastNight }));
  const rhr: DailyPoint[] = metricRows.map((r) => ({ date: r.date, value: r.restingHr }));
  const sleep: DailyPoint[] = sleepRows.map((r) => ({ date: r.date, value: r.sleepSeconds }));
  const sleepScore: DailyPoint[] = sleepRows.map((r) => ({ date: r.date, value: r.score }));
  const activities: ActivityLoad[] = activityRows.flatMap((a) =>
    a.date === null ? [] : [{ date: a.date, load: a.trainingLoad }]
  );
  return {
    input: { asOf, hrv, rhr, sleep, sleepScore, activities },
    metricRows,
    sleepRows,
    activityRows,
  };
}
