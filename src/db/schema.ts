import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { newId } from './id';

const id = () =>
  text('id', { length: 26 })
    .primaryKey()
    .$defaultFn(() => newId());

const nowMs = () =>
  integer({ mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

/** Verbatim Garmin responses. One row per (source, kind, date); a re-pull overwrites it. */
export const rawJson = sqliteTable(
  'raw_json',
  {
    id: id(),
    source: text().notNull(),
    kind: text().notNull(),
    /** Local calendar day, YYYY-MM-DD. */
    date: text({ length: 10 }).notNull(),
    payload: text({ mode: 'json' }).$type<unknown>().notNull(),
    fetchedAt: nowMs(),
  },
  (t) => [
    uniqueIndex('raw_json_source_kind_date_uq').on(t.source, t.kind, t.date),
    index('raw_json_kind_date_idx').on(t.kind, t.date),
  ]
);

export const SYNC_TRIGGERS = ['manual', 'schedule'] as const;
export const SYNC_STATUSES = ['running', 'success', 'error'] as const;
/** Machine-readable failure cause. Null for generic errors (see `error`). */
export const SYNC_ERROR_CODES = ['keyInvalid'] as const;

export const syncRun = sqliteTable(
  'sync_run',
  {
    id: id(),
    trigger: text({ enum: SYNC_TRIGGERS }).notNull(),
    status: text({ enum: SYNC_STATUSES }).notNull().default('running'),
    startedAt: nowMs(),
    finishedAt: integer({ mode: 'timestamp_ms' }),
    error: text(),
    errorCode: text({ enum: SYNC_ERROR_CODES }),
  },
  (t) => [index('sync_run_started_idx').on(t.startedAt)]
);

export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text({ mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: nowMs(),
});

/** Self-reported feeling for one local day (YYYY-MM-DD). At most one row per day. */
export const FEELINGS = ['rough', 'tired', 'ok', 'good', 'great'] as const;

export const dailyCheckin = sqliteTable(
  'daily_checkin',
  {
    id: id(),
    date: text({ length: 10 }).notNull(),
    feeling: text({ enum: FEELINGS }).notNull(),
    updatedAt: nowMs(),
  },
  (t) => [uniqueIndex('daily_checkin_date_uq').on(t.date)]
);

/** Injury or illness the user tells the coach about. `resolvedOn` null = still active. */
export const niggle = sqliteTable(
  'niggle',
  {
    id: id(),
    label: text().notNull(),
    bodyArea: text(),
    severity: integer().notNull().default(1),
    startedOn: text({ length: 10 }).notNull(),
    resolvedOn: text({ length: 10 }),
    note: text(),
    createdAt: nowMs(),
  },
  (t) => [index('niggle_active_idx').on(t.resolvedOn)]
);

/** Training goal. The repo keeps one active goal at a time. */
export const goal = sqliteTable('goal', {
  id: id(),
  event: text().notNull(),
  /** Event day, YYYY-MM-DD. */
  date: text({ length: 10 }).notNull(),
  target: text(),
  active: integer({ mode: 'boolean' }).notNull().default(true),
  createdAt: nowMs(),
});

/** Weekly training slot. `weekday` 1 = Monday ... 7 = Sunday; times are local HH:MM. */
export const trainingSlot = sqliteTable(
  'training_slot',
  {
    id: id(),
    weekday: integer().notNull(),
    start: text({ length: 5 }).notNull(),
    end: text({ length: 5 }).notNull(),
    kind: text().notNull(),
    active: integer({ mode: 'boolean' }).notNull().default(true),
  },
  (t) => [index('training_slot_weekday_idx').on(t.weekday)]
);

/**
 * Typed health tables (GC-29). Filled from `raw_json` by `src/project`. Every value column is
 * nullable: Garmin returns `--`, 204 or null for missing data, and missing is stored as NULL, never 0.
 */

/** One row per local day with the day-level numbers the screens read. Partial writes merge by column. */
export const dailyMetric = sqliteTable('daily_metric', {
  /** Local calendar day, YYYY-MM-DD. */
  date: text({ length: 10 }).primaryKey(),
  restingHr: integer(),
  hrvLastNight: real(),
  hrvWeeklyAvg: real(),
  bodyBatteryCharged: integer(),
  bodyBatteryDrained: integer(),
  stressOverall: integer(),
  steps: integer(),
});

/** One row per sleep night (the calendar day Garmin files it under). Times in seconds. */
export const sleepNight = sqliteTable('sleep_night', {
  date: text({ length: 10 }).primaryKey(),
  sleepSeconds: integer(),
  napSeconds: integer(),
  deepSeconds: integer(),
  lightSeconds: integer(),
  remSeconds: integer(),
  awakeSeconds: integer(),
  score: integer(),
});

/** VO₂max reading for a day. Garmin only returns days where the value changed. */
export const vo2maxReading = sqliteTable(
  'vo2max_reading',
  {
    id: id(),
    date: text({ length: 10 }).notNull(),
    vo2Max: real(),
    sport: text(),
  },
  (t) => [uniqueIndex('vo2max_reading_date_uq').on(t.date)]
);

/** Garmin fitness age, pulled once per run and stored under the run's last day. */
export const fitnessAge = sqliteTable(
  'fitness_age',
  {
    id: id(),
    date: text({ length: 10 }).notNull(),
    chronologicalAge: integer(),
    /** Garmin returns fractional ages (e.g. 37.14), so these are real, not integer. */
    fitnessAge: real(),
    achievableFitnessAge: real(),
    previousFitnessAge: real(),
  },
  (t) => [uniqueIndex('fitness_age_date_uq').on(t.date)]
);

/**
 * One Garmin activity. Only `garminId` is required: payloads vary by sport (96 keys for a run,
 * 73 for a swim), so every other column is nullable. Units: metres, seconds, bpm.
 */
export const activity = sqliteTable(
  'activity',
  {
    id: id(),
    garminId: text().notNull(),
    /** Local start day, YYYY-MM-DD. */
    date: text({ length: 10 }),
    startTime: text(),
    typeKey: text(),
    durationS: real(),
    distanceM: real(),
    avgHr: integer(),
    maxHr: integer(),
    teAerobic: real(),
    teAnaerobic: real(),
    trainingLoad: real(),
    /** Garmin returns fractional seconds (e.g. 55.059), so zone times are real. */
    hrZone1S: real(),
    hrZone2S: real(),
    hrZone3S: real(),
    hrZone4S: real(),
    hrZone5S: real(),
  },
  (t) => [
    uniqueIndex('activity_garmin_id_uq').on(t.garminId),
    index('activity_date_idx').on(t.date),
  ]
);

export type RawJsonRow = typeof rawJson.$inferSelect;
export type SyncRunRow = typeof syncRun.$inferSelect;
export type SettingRow = typeof settings.$inferSelect;
export type DailyCheckinRow = typeof dailyCheckin.$inferSelect;
export type NiggleRow = typeof niggle.$inferSelect;
export type GoalRow = typeof goal.$inferSelect;
export type TrainingSlotRow = typeof trainingSlot.$inferSelect;
export type DailyMetricRow = typeof dailyMetric.$inferSelect;
export type SleepNightRow = typeof sleepNight.$inferSelect;
export type Vo2maxReadingRow = typeof vo2maxReading.$inferSelect;
export type FitnessAgeRow = typeof fitnessAge.$inferSelect;
export type ActivityRow = typeof activity.$inferSelect;

export * from './auth-schema';
