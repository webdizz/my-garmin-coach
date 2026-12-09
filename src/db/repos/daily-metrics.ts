import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Db } from '../client';
import {
  dailyMetric,
  fitnessAge,
  sleepNight,
  vo2maxReading,
  type DailyMetricRow,
  type FitnessAgeRow,
  type SleepNightRow,
  type Vo2maxReadingRow,
} from '../schema';
import { assertNonNegative, definedOnly, parseDay } from './day';

/** Column values for a day. `undefined` leaves a column as it is; `null` writes NULL. */
export type DailyMetricPatch = Partial<Omit<typeof dailyMetric.$inferInsert, 'date'>>;
export type SleepNightPatch = Partial<Omit<typeof sleepNight.$inferInsert, 'date'>>;
export type Vo2maxPatch = Partial<Omit<typeof vo2maxReading.$inferInsert, 'id' | 'date'>>;
export type FitnessAgePatch = Partial<Omit<typeof fitnessAge.$inferInsert, 'id' | 'date'>>;

/** The numeric entries of a patch, so text columns (e.g. `sport`) skip the number check. */
function numericOnly(patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => typeof v !== 'string'));
}

/** Column values keyed by name. `undefined` is skipped, `null` writes NULL. */
type ColumnPatch = Record<string, number | string | null | undefined>;

/** Shared by repos keyed on `date` (daily_metric, sleep_night): a partial write merges by column. */
async function upsertByDate(
  db: Db,
  table: typeof dailyMetric | typeof sleepNight,
  date: string,
  patch: ColumnPatch
): Promise<void> {
  const day = parseDay(date);
  assertNonNegative(numericOnly(patch));
  const set = definedOnly(patch);
  if (Object.keys(set).length === 0) {
    await db.insert(table).values({ date: day }).onConflictDoNothing();
    return;
  }
  await db
    .insert(table)
    .values({ date: day, ...set })
    .onConflictDoUpdate({ target: table.date, set });
}

export function dailyMetricRepo(db: Db) {
  return {
    /** Merge `patch` into the day's row, creating it if needed. */
    upsert: (date: string, patch: DailyMetricPatch) => upsertByDate(db, dailyMetric, date, patch),

    async get(date: string): Promise<DailyMetricRow | undefined> {
      const [row] = await db
        .select()
        .from(dailyMetric)
        .where(eq(dailyMetric.date, parseDay(date)));
      return row;
    },

    /** Inclusive range, oldest first. */
    range(from: string, to: string): Promise<DailyMetricRow[]> {
      return db
        .select()
        .from(dailyMetric)
        .where(
          and(
            gte(dailyMetric.date, parseDay(from, 'from')),
            lte(dailyMetric.date, parseDay(to, 'to'))
          )
        )
        .orderBy(asc(dailyMetric.date));
    },
  };
}

export function sleepNightRepo(db: Db) {
  return {
    upsert: (date: string, patch: SleepNightPatch) => upsertByDate(db, sleepNight, date, patch),

    async get(date: string): Promise<SleepNightRow | undefined> {
      const [row] = await db
        .select()
        .from(sleepNight)
        .where(eq(sleepNight.date, parseDay(date)));
      return row;
    },

    range(from: string, to: string): Promise<SleepNightRow[]> {
      return db
        .select()
        .from(sleepNight)
        .where(
          and(
            gte(sleepNight.date, parseDay(from, 'from')),
            lte(sleepNight.date, parseDay(to, 'to'))
          )
        )
        .orderBy(asc(sleepNight.date));
    },
  };
}

export function vo2maxRepo(db: Db) {
  return {
    /** One reading per day. A re-pull of the same day overwrites it. */
    async upsert(date: string, patch: Vo2maxPatch): Promise<void> {
      const day = parseDay(date);
      assertNonNegative(numericOnly(patch));
      const set = definedOnly(patch);
      if (Object.keys(set).length === 0) {
        await db.insert(vo2maxReading).values({ date: day }).onConflictDoNothing();
        return;
      }
      await db
        .insert(vo2maxReading)
        .values({ date: day, ...set })
        .onConflictDoUpdate({ target: vo2maxReading.date, set });
    },

    range(from: string, to: string): Promise<Vo2maxReadingRow[]> {
      return db
        .select()
        .from(vo2maxReading)
        .where(
          and(
            gte(vo2maxReading.date, parseDay(from, 'from')),
            lte(vo2maxReading.date, parseDay(to, 'to'))
          )
        )
        .orderBy(asc(vo2maxReading.date));
    },
  };
}

export function fitnessAgeRepo(db: Db) {
  return {
    /** One reading per day. Garmin's fitness age is pulled once per run, stored under the run's last day. */
    async upsert(date: string, patch: FitnessAgePatch): Promise<void> {
      const day = parseDay(date);
      assertNonNegative(numericOnly(patch));
      const set = definedOnly(patch);
      if (Object.keys(set).length === 0) {
        await db.insert(fitnessAge).values({ date: day }).onConflictDoNothing();
        return;
      }
      await db
        .insert(fitnessAge)
        .values({ date: day, ...set })
        .onConflictDoUpdate({ target: fitnessAge.date, set });
    },

    async get(date: string): Promise<FitnessAgeRow | undefined> {
      const [row] = await db
        .select()
        .from(fitnessAge)
        .where(eq(fitnessAge.date, parseDay(date)));
      return row;
    },
  };
}
