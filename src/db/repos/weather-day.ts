import { desc, gte, lte, and } from 'drizzle-orm';
import type { Db } from '../client';
import { weatherDay, type WeatherDayRow } from '../schema';
import { parseDay } from './day';

/** One day of forecast as the provider returns it (already in local calendar days). */
export interface WeatherDayInput {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipMm: number;
  precipProbPct: number;
  windMaxKph: number;
  fetchedAt: Date;
}

export function weatherDayRepo(db: Db) {
  return {
    /** Upserts forecast days by date. Existing rows for the same day are replaced. */
    async upsert(rows: readonly WeatherDayInput[]): Promise<void> {
      const values = rows.map((r) => ({ ...r, date: parseDay(r.date) }));
      await db.transaction(async (tx) => {
        for (const v of values) {
          await tx
            .insert(weatherDay)
            .values(v)
            .onConflictDoUpdate({ target: weatherDay.date, set: v });
        }
      });
    },

    /** Removes every stored forecast day. Used when the location is cleared or moved. */
    async clear(): Promise<void> {
      await db.delete(weatherDay);
    },

    /** Forecast days from `from` to `to` inclusive, ordered by day. */
    async range(from: string, to: string): Promise<WeatherDayRow[]> {
      return db
        .select()
        .from(weatherDay)
        .where(
          and(
            gte(weatherDay.date, parseDay(from, 'from')),
            lte(weatherDay.date, parseDay(to, 'to'))
          )
        )
        .orderBy(weatherDay.date);
    },

    /** Most recent fetch time across all stored days, or undefined when nothing was fetched. */
    async latestFetchedAt(): Promise<Date | undefined> {
      const rows = await db
        .select({ fetchedAt: weatherDay.fetchedAt })
        .from(weatherDay)
        .orderBy(desc(weatherDay.fetchedAt))
        .limit(1);
      return rows.at(0)?.fetchedAt;
    },
  };
}
