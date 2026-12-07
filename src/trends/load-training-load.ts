import 'server-only';
import { getDb } from '@/db';
import { mondayOf } from '@/db/repos/day';
import { activityLoadQuery } from '@/db/repos/series';
import { CHRONIC_DAYS, trainingLoad } from '@/metrics/load';
import { grainFor } from './ranges';
import { addDays, windowFor } from './window';

/** The ratio chart never shows more than this many days, whatever range is picked. */
export const LOAD_DISPLAY_DAYS = 90;

type LoadPoint = { date: string; ratio: number | null };
export type TrainingLoadSeries =
  | { status: 'ok'; points: LoadPoint[]; displayDays: number; noteRequired: boolean }
  | { status: 'error'; errorName: string };

/**
 * Reads the acute/chronic ratio at the range grain over at most the last 90 days.
 * Each point is the ratio as of the last in-range day of its bucket. Days before the display
 * window are read too, because the 28-day chronic window needs them.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadTrainingLoadSeries(
  days: number,
  now: Date = new Date()
): Promise<TrainingLoadSeries> {
  const displayDays = Math.min(days, LOAD_DISPLAY_DAYS);
  const { to } = windowFor(now, displayDays);
  const displayFrom = addDays(to, -(displayDays - 1));
  const grain = grainFor(days);

  let rows;
  try {
    const db = await getDb();
    rows = await activityLoadQuery(db, addDays(displayFrom, -(CHRONIC_DAYS - 1)), to);
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('Training load read failed:', errorName);
    return { status: 'error', errorName };
  }

  const activities = rows
    .filter((r): r is typeof r & { date: string } => r.date !== null)
    .map((r) => ({ date: r.date, load: r.trainingLoad }));

  const lastDayOf = new Map<string, string>();
  for (let day = displayFrom; day <= to; day = addDays(day, 1)) {
    lastDayOf.set(grain === 'week' ? mondayOf(day) : day, day);
  }
  const points = [...lastDayOf].map(([date, asOf]) => ({
    date,
    ratio: trainingLoad(activities, asOf).ratio,
  }));
  return { status: 'ok', points, displayDays, noteRequired: days >= LOAD_DISPLAY_DAYS };
}
