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
  /** Earliest reading taken before 12:00 Europe/London, in grams (GC-50). */
  morningWeightG: real(),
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
  /** Garmin sleep-window alignment from `sleepAlignment.status` (e.g. `ALIGNED`, `BEHIND`). Null when absent. */
  alignmentStatus: text(),
  /** Sleep start as ms since epoch, shifted to local wall time (GC-59). Null when absent. */
  sleepStartLocalMs: integer(),
  /** Sleep end as ms since epoch, shifted to local wall time (GC-59). Null when absent. */
  sleepEndLocalMs: integer(),
  /** Body battery level nearest sleep start, within 90 min (GC-60). Null when no reading. */
  bodyBatteryAtSleep: integer(),
  /** Body battery level nearest wake, within 90 min (GC-60). Null when no reading. */
  bodyBatteryAtWake: integer(),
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
    /** Garmin `trainingEffectLabel`, e.g. AEROBIC_BASE. Nullable: older payloads may lack it. */
    teLabel: text(),
    /** Average running cadence, steps per minute. Null for non-run activities. */
    avgRunCadence: real(),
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
    index('activity_start_time_idx').on(t.date, t.startTime),
  ]
);

/**
 * Training plan (GC-30). A week is keyed by its Monday (`weekStart`, YYYY-MM-DD). No foreign keys,
 * matching the other tables: references are checked in the repo. A suggestion never changes a slot
 * until it is applied (D11).
 */
export const PLAN_WEEK_STATUSES = ['draft', 'active', 'closed'] as const;
export const SLOT_STATUSES = ['planned', 'done', 'skipped', 'moved'] as const;
export const INTENSITIES = ['easy', 'moderate', 'hard'] as const;
export const SUGGESTION_STATES = ['pending', 'applied', 'kept'] as const;

export type Intensity = (typeof INTENSITIES)[number];

/** Fields a suggestion may change. `durationS` is seconds, like `activity.durationS`. */
export interface SlotPatch {
  date?: string;
  sport?: string;
  sessionType?: string;
  durationS?: number;
  intensity?: Intensity;
}

/** One number behind a suggestion. Same fields as `Evidence` in `src/metrics/types.ts`, minus `n`. */
export interface SuggestionMetric {
  metric: string;
  value: number;
  unit: string;
  from: string;
  to: string;
}

export const planWeek = sqliteTable('plan_week', {
  /** Monday of the week, YYYY-MM-DD. */
  weekStart: text({ length: 10 }).primaryKey(),
  goalId: text({ length: 26 }),
  status: text({ enum: PLAN_WEEK_STATUSES }).notNull().default('draft'),
  summary: text(),
  updatedAt: nowMs(),
});

export const planSlot = sqliteTable(
  'plan_slot',
  {
    id: id(),
    weekStart: text({ length: 10 }).notNull(),
    /** Local calendar day, YYYY-MM-DD. Differs from the week's days only after a move. */
    date: text({ length: 10 }).notNull(),
    /** `training_slot.id` this session came from. Unchecked by the database (no foreign keys). */
    slotRef: text({ length: 26 }),
    sport: text().notNull(),
    sessionType: text(),
    durationS: integer(),
    intensity: text({ enum: INTENSITIES }),
    status: text({ enum: SLOT_STATUSES }).notNull().default('planned'),
    /** `activity.id` that fulfilled this slot. */
    activityId: text({ length: 26 }),
  },
  (t) => [index('plan_slot_week_idx').on(t.weekStart), index('plan_slot_date_idx').on(t.date)]
);

export const planSuggestion = sqliteTable(
  'plan_suggestion',
  {
    id: id(),
    slotId: text({ length: 26 }).notNull(),
    proposedChange: text({ mode: 'json' }).$type<SlotPatch>().notNull(),
    reason: text().notNull(),
    metricsUsed: text({ mode: 'json' }).$type<SuggestionMetric[]>().notNull(),
    state: text({ enum: SUGGESTION_STATES }).notNull().default('pending'),
    /** The slot row as it was before apply. Restored by undo. Only columns present are written back. */
    previousSnapshot: text({ mode: 'json' }).$type<typeof planSlot.$inferSelect>(),
    createdAt: nowMs(),
    decidedAt: integer({ mode: 'timestamp_ms' }),
  },
  (t) => [index('plan_suggestion_slot_state_idx').on(t.slotId, t.state)]
);

/** Current forecast for one slot (one row per slot). `ok` null = no limits to judge against. */
export const weatherForecast = sqliteTable('weather_forecast', {
  slotId: text({ length: 26 }).primaryKey(),
  fetchedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  tempC: real(),
  precipMm: real(),
  precipProbPct: integer(),
  ok: integer({ mode: 'boolean' }),
});

/** Daily forecast for one local day (GC-15). Re-fetched by the weather schedule; one row per day. */
export const weatherDay = sqliteTable('weather_day', {
  /** Local calendar day, YYYY-MM-DD. */
  date: text({ length: 10 }).primaryKey(),
  tempMinC: real().notNull(),
  tempMaxC: real().notNull(),
  precipMm: real().notNull(),
  precipProbPct: real().notNull(),
  windMaxKph: real().notNull(),
  fetchedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/**
 * Coach (GC-32). Threads are free, not tied to a plan week: `updatedAt` drives "current" vs "past".
 * Messages are provider-neutral. `toolCalls` and `citedMetrics` are JSON text. Foreign keys cascade.
 * `coach_message_fts` is a hand-written FTS5 table (see the migration); the message repo keeps it in sync.
 */
export const COACH_ROLES = ['user', 'assistant', 'tool', 'system'] as const;
export const ATTACHMENT_KINDS = ['summary', 'metrics', 'full_thread'] as const;
export const MEMORY_SOURCES = ['user', 'auto'] as const;

export const coachThread = sqliteTable(
  'coach_thread',
  {
    id: id(),
    title: text().notNull().default(''),
    summary: text(),
    summaryTokens: integer().notNull().default(0),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  },
  (t) => [index('coach_thread_updated_idx').on(t.updatedAt)]
);

export const coachMessage = sqliteTable(
  'coach_message',
  {
    id: id(),
    threadId: text({ length: 26 })
      .notNull()
      .references(() => coachThread.id, { onDelete: 'cascade' }),
    role: text({ enum: COACH_ROLES }).notNull(),
    content: text().notNull(),
    tokenCount: integer().notNull().default(0),
    toolCalls: text({ mode: 'json' }).$type<unknown>(),
    citedMetrics: text({ mode: 'json' }).$type<SuggestionMetric[]>(),
    createdAt: nowMs(),
  },
  (t) => [index('coach_message_thread_created_idx').on(t.threadId, t.createdAt)]
);

/** Attached to the next message only. The app layer enforces that rule (GC-12 and later). */
export const messageAttachment = sqliteTable(
  'message_attachment',
  {
    id: id(),
    messageId: text({ length: 26 })
      .notNull()
      .references(() => coachMessage.id, { onDelete: 'cascade' }),
    kind: text({ enum: ATTACHMENT_KINDS }).notNull(),
    sourceThreadId: text({ length: 26 }).references(() => coachThread.id, { onDelete: 'cascade' }),
    tokenEstimate: integer().notNull().default(0),
  },
  (t) => [index('message_attachment_message_idx').on(t.messageId)]
);

export const coachMemory = sqliteTable('coach_memory', {
  id: id(),
  fact: text().notNull(),
  source: text({ enum: MEMORY_SOURCES }).notNull(),
  pinned: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt: nowMs(),
  updatedAt: nowMs(),
});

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
export type PlanWeekRow = typeof planWeek.$inferSelect;
export type PlanSlotRow = typeof planSlot.$inferSelect;
export type PlanSuggestionRow = typeof planSuggestion.$inferSelect;
export type WeatherForecastRow = typeof weatherForecast.$inferSelect;
export type WeatherDayRow = typeof weatherDay.$inferSelect;
export type CoachThreadRow = typeof coachThread.$inferSelect;
export type CoachMessageRow = typeof coachMessage.$inferSelect;
export type MessageAttachmentRow = typeof messageAttachment.$inferSelect;
export type CoachMemoryRow = typeof coachMemory.$inferSelect;

export * from './auth-schema';
