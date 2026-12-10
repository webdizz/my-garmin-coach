import { and, asc, gte, lte } from 'drizzle-orm';
import type { Db } from '../client';
import { activity, dailyMetric, vo2maxReading } from '../schema';
import { pickVo2Sport } from '../vo2max-sports';
import { bucketSeries, type Grain, type Point } from './bucket';
import { parseDay } from './day';

const DAY_MS = 86_400_000;
const MAX_LOAD_SPAN_DAYS = 90;

/**
 * Activity range read for `trainingLoad`. Selects `date`, `trainingLoad` and `startTime`
 * so `activity_start_time_idx` (date, startTime) covers the read.
 */
export function activityLoadQuery(db: Db, from: string, to: string) {
  return db
    .select({
      date: activity.date,
      trainingLoad: activity.trainingLoad,
      startTime: activity.startTime,
    })
    .from(activity)
    .where(and(gte(activity.date, from), lte(activity.date, to)))
    .orderBy(asc(activity.date), asc(activity.startTime));
}

/** Chart series for the trends screens. The caller picks the grain. */
export function seriesRepo(db: Db) {
  const dailyRows = (from: string, to: string) =>
    db
      .select({
        date: dailyMetric.date,
        hrvLastNight: dailyMetric.hrvLastNight,
        restingHr: dailyMetric.restingHr,
        morningWeightG: dailyMetric.morningWeightG,
      })
      .from(dailyMetric)
      .where(and(gte(dailyMetric.date, from), lte(dailyMetric.date, to)))
      .orderBy(asc(dailyMetric.date));

  return {
    async hrv(from: string, to: string, grain: Grain): Promise<Point[]> {
      const rows = await dailyRows(parseDay(from, 'from'), parseDay(to, 'to'));
      return bucketSeries(
        from,
        to,
        grain,
        rows.map((r) => ({ date: r.date, value: r.hrvLastNight })),
        'mean'
      );
    },

    async restingHr(from: string, to: string, grain: Grain): Promise<Point[]> {
      const rows = await dailyRows(parseDay(from, 'from'), parseDay(to, 'to'));
      return bucketSeries(
        from,
        to,
        grain,
        rows.map((r) => ({ date: r.date, value: r.restingHr })),
        'mean'
      );
    },

    /** Morning weight in grams, as stored. The loader converts to kg for display. */
    async weight(from: string, to: string, grain: Grain): Promise<Point[]> {
      const rows = await dailyRows(parseDay(from, 'from'), parseDay(to, 'to'));
      return bucketSeries(
        from,
        to,
        grain,
        rows.map((r) => ({ date: r.date, value: r.morningWeightG })),
        'mean'
      );
    },

    async vo2max(from: string, to: string, grain: Grain): Promise<Point[]> {
      const rows = await db
        .select({
          date: vo2maxReading.date,
          vo2Max: vo2maxReading.vo2Max,
          sport: vo2maxReading.sport,
        })
        .from(vo2maxReading)
        .where(
          and(
            gte(vo2maxReading.date, parseDay(from, 'from')),
            lte(vo2maxReading.date, parseDay(to, 'to'))
          )
        )
        .orderBy(asc(vo2maxReading.date));
      const sport = pickVo2Sport(rows);
      const kept = sport === null ? [] : rows.filter((r) => r.sport === sport);
      return bucketSeries(
        from,
        to,
        grain,
        kept.map((r) => ({ date: r.date, value: r.vo2Max })),
        'last'
      );
    },

    /** Every sport's VO2max series over the range. A null sport is filed under 'other'. */
    async vo2maxBySport(from: string, to: string, grain: Grain): Promise<Record<string, Point[]>> {
      const rows = await db
        .select({
          date: vo2maxReading.date,
          vo2Max: vo2maxReading.vo2Max,
          sport: vo2maxReading.sport,
        })
        .from(vo2maxReading)
        .where(
          and(
            gte(vo2maxReading.date, parseDay(from, 'from')),
            lte(vo2maxReading.date, parseDay(to, 'to'))
          )
        )
        .orderBy(asc(vo2maxReading.date));
      const groups = new Map<string, { date: string; value: number | null }[]>();
      for (const r of rows) {
        const key = r.sport ?? 'other';
        const list = groups.get(key) ?? [];
        list.push({ date: r.date, value: r.vo2Max });
        groups.set(key, list);
      }
      const out: Record<string, Point[]> = {};
      for (const [key, list] of groups) out[key] = bucketSeries(from, to, grain, list, 'last');
      return out;
    },

    async trainingLoad(from: string, to: string, grain: Grain): Promise<Point[]> {
      const fromDay = parseDay(from, 'from');
      const toDay = parseDay(to, 'to');
      const span =
        (Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS + 1;
      if (span > MAX_LOAD_SPAN_DAYS) {
        throw new RangeError(`training load range is capped at ${MAX_LOAD_SPAN_DAYS} days`);
      }
      const rows = await activityLoadQuery(db, fromDay, toDay);
      return bucketSeries(
        from,
        to,
        grain,
        rows.map((r) => ({ date: r.date, value: r.trainingLoad })),
        'sum'
      );
    },
  };
}
