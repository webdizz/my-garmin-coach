import { and, asc, eq, gt, gte, inArray, lte } from 'drizzle-orm';
import type { Db } from '../client';
import {
  activity,
  goal,
  INTENSITIES,
  planSlot,
  planSuggestion,
  planWeek,
  PLAN_WEEK_STATUSES,
  SLOT_STATUSES,
  SUGGESTION_STATES,
  trainingSlot,
  weatherForecast,
  type Intensity,
  type PlanSlotRow,
  type PlanSuggestionRow,
  type PlanWeekRow,
  type SlotPatch,
  type SuggestionMetric,
  type WeatherForecastRow,
} from '../schema';
import { addDays, assertMonday, mondayOf, parseDay } from './day';
import { isStale, weatherOk, type WeatherLimits } from './plan-rules';

const MAX_TEXT = 120;
const MAX_REASON = 500;
const MAX_ID = 26;
const PATCH_KEYS = ['date', 'sport', 'sessionType', 'durationS', 'intensity'] as const;

/** True when a slot's sessionType is a pick option id (GC-41). Passed in: the repo does not import the library. */
type IsPickId = (sessionType: string | null) => boolean;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type PlanWeekStatus = (typeof PLAN_WEEK_STATUSES)[number];
type SlotStatus = (typeof SLOT_STATUSES)[number];
type SuggestionState = (typeof SUGGESTION_STATES)[number];

/** A plan call that cannot apply to the stored state, or names an unknown id. Names the field and state, never the data. */
export class PlanStateError extends Error {}

/** Bad input to a plan call. The message names the field only, never the value. */
export class PlanInputError extends Error {}

/** An id names no row. Routes map this to 404, unlike other state errors (409). */
export class PlanNotFoundError extends PlanStateError {}

/** Forecast values as the caller has them. `null` = not reported. */
export interface ForecastInput {
  fetchedAt: Date;
  tempC?: number | null;
  precipMm?: number | null;
  precipProbPct?: number | null;
}

/** Weekly training load. `load` is null when no activity in the week has a Garmin load. */
export interface WeeklyLoad {
  weekStart: string;
  load: number | null;
  activities: number;
  /** Activities with no Garmin load. They are not counted as 0. */
  missingLoad: number;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new PlanInputError(`${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) throw new PlanInputError(`${field} must be at most ${max} characters`);
  return trimmed;
}

function optional<T>(value: unknown, parse: (v: unknown) => T): T | null {
  return value === undefined || value === null ? null : parse(value);
}

function enumValue<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new PlanInputError(`${field} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

function wholeSeconds(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new PlanInputError(`${field} must be a whole number of seconds`);
  }
  return value;
}

/** Checks a suggestion's patch: only known keys, each one valid, at least one key. */
function parsePatch(input: unknown): SlotPatch {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new PlanInputError('proposedChange must be an object');
  }
  const src = input as Record<string, unknown>;
  for (const key of Object.keys(src)) {
    if (!(PATCH_KEYS as readonly string[]).includes(key)) {
      throw new PlanInputError(`proposedChange.${key} is not a plan field`);
    }
  }
  const patch: SlotPatch = {};
  if (src.date !== undefined) patch.date = parseDay(src.date, 'date');
  if (src.sport !== undefined) patch.sport = text(src.sport, 'sport', MAX_TEXT);
  if (src.sessionType !== undefined) {
    patch.sessionType = text(src.sessionType, 'sessionType', MAX_TEXT);
  }
  if (src.durationS !== undefined) patch.durationS = wholeSeconds(src.durationS, 'durationS');
  if (src.intensity !== undefined) {
    patch.intensity = enumValue<Intensity>(src.intensity, 'intensity', INTENSITIES);
  }
  if (Object.keys(patch).length === 0) {
    throw new PlanInputError('proposedChange must change at least one field');
  }
  return patch;
}

function parseMetrics(input: unknown): SuggestionMetric[] {
  if (!Array.isArray(input)) throw new PlanInputError('metricsUsed must be a list');
  return input.map((item) => {
    if (typeof item !== 'object' || item === null) {
      throw new PlanInputError('metricsUsed items must be objects');
    }
    const m = item as Record<string, unknown>;
    if (typeof m.value !== 'number' || !Number.isFinite(m.value)) {
      throw new PlanInputError('metricsUsed.value must be a finite number');
    }
    return {
      metric: text(m.metric, 'metricsUsed.metric', MAX_TEXT),
      value: m.value,
      unit: text(m.unit, 'metricsUsed.unit', MAX_TEXT),
      from: parseDay(m.from, 'metricsUsed.from'),
      to: parseDay(m.to, 'metricsUsed.to'),
    };
  });
}

/** Throws a bad-input error unless the lookup finds a row. Only the message names the field. */
async function assertRef(lookup: Promise<unknown[]>, message: string): Promise<void> {
  if ((await lookup).length === 0) throw new PlanInputError(message);
}

/**
 * The columns undo writes back: only the ones the patch changed, taken from the snapshot. A column
 * missing from an old snapshot stays as it is. `status` comes back only when apply moved the slot
 * and nothing has changed the status since. Later links or status changes are kept.
 */
function restoreValues(
  patch: SlotPatch,
  snapshot: PlanSlotRow,
  current: PlanSlotRow
): Partial<PlanSlotRow> {
  const values: Partial<PlanSlotRow> = {};
  for (const key of PATCH_KEYS) {
    if (patch[key] !== undefined && key in snapshot)
      Object.assign(values, { [key]: snapshot[key] });
  }
  const movedByApply = patch.date !== undefined && patch.date !== snapshot.date;
  if (movedByApply && current.status === 'moved' && 'status' in snapshot) {
    values.status = snapshot.status;
  }
  return values;
}

async function suggestionOrThrow(tx: Tx, id: string): Promise<PlanSuggestionRow> {
  const row = (await tx.select().from(planSuggestion).where(eq(planSuggestion.id, id))).at(0);
  if (!row) throw new PlanNotFoundError('suggestion id not found');
  return row;
}

function assertState(row: PlanSuggestionRow, allowed: SuggestionState[]): void {
  if (!allowed.includes(row.state)) {
    throw new PlanStateError(
      `suggestion state is ${row.state}; this action needs ${allowed.join(' or ')}`
    );
  }
}

/** Moves a suggestion from `from` to the values given. Guarded by the state, so a race cannot apply twice. */
async function transition(
  tx: Tx,
  id: string,
  from: SuggestionState,
  values: Partial<typeof planSuggestion.$inferInsert>
): Promise<PlanSuggestionRow> {
  const rows = await tx
    .update(planSuggestion)
    .set(values)
    .where(and(eq(planSuggestion.id, id), eq(planSuggestion.state, from)))
    .returning();
  if (rows.length === 0) throw new PlanStateError('suggestion state changed; reload and retry');
  return rows[0];
}

/**
 * A decision time strictly later than any applied decision on the same slot. Undo depends on
 * this order, and two applies in the same millisecond would otherwise tie.
 */
async function nextDecisionTime(tx: Tx, slotId: string): Promise<Date> {
  const applied = await tx
    .select({ decidedAt: planSuggestion.decidedAt })
    .from(planSuggestion)
    .where(and(eq(planSuggestion.slotId, slotId), eq(planSuggestion.state, 'applied')));
  const latest = applied.reduce(
    (max, row) => (row.decidedAt && row.decidedAt.getTime() > max ? row.decidedAt.getTime() : max),
    0
  );
  return new Date(Math.max(Date.now(), latest + 1));
}

/** Deletes plan slots with their forecasts and suggestions (no foreign keys). Empty list is a no-op. */
async function deleteSlotRows(tx: Tx, slotIds: readonly string[]): Promise<void> {
  if (slotIds.length === 0) return;
  await tx.delete(weatherForecast).where(inArray(weatherForecast.slotId, [...slotIds]));
  await tx.delete(planSuggestion).where(inArray(planSuggestion.slotId, [...slotIds]));
  await tx.delete(planSlot).where(inArray(planSlot.id, [...slotIds]));
}

export function planRepo(db: Db) {
  return {
    /** Inserts or updates a plan week. Only the given fields change. `weekStart` must be a Monday. */
    async upsertWeek(
      weekStart: unknown,
      values: { goalId?: unknown; status?: unknown; summary?: unknown } = {}
    ): Promise<PlanWeekRow> {
      const day = assertMonday(weekStart);
      // A field that was not passed stays undefined, so it is left out of the write.
      const patch = {
        goalId:
          values.goalId === undefined
            ? undefined
            : optional(values.goalId, (v) => text(v, 'goalId', MAX_ID)),
        status:
          values.status === undefined
            ? undefined
            : enumValue<PlanWeekStatus>(values.status, 'status', PLAN_WEEK_STATUSES),
        summary:
          values.summary === undefined
            ? undefined
            : optional(values.summary, (v) => text(v, 'summary', MAX_REASON)),
      };
      if (typeof patch.goalId === 'string') {
        await assertRef(
          db.select({ id: goal.id }).from(goal).where(eq(goal.id, patch.goalId)).limit(1),
          'goalId does not match a goal'
        );
      }
      const set = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined)
      );
      const [row] = await db
        .insert(planWeek)
        .values({ weekStart: day, ...set })
        .onConflictDoUpdate({ target: planWeek.weekStart, set: { ...set, updatedAt: new Date() } })
        .returning();
      return row;
    },

    async week(weekStart: unknown): Promise<PlanWeekRow | undefined> {
      const [row] = await db
        .select()
        .from(planWeek)
        .where(eq(planWeek.weekStart, assertMonday(weekStart)));
      return row;
    },

    /** Adds a planned session. `date` must fall inside the week that starts on `weekStart`. */
    async addSlot(input: {
      weekStart: unknown;
      date: unknown;
      sport: unknown;
      slotRef?: unknown;
      sessionType?: unknown;
      durationS?: unknown;
      intensity?: unknown;
    }): Promise<PlanSlotRow> {
      const weekStart = assertMonday(input.weekStart);
      const date = parseDay(input.date);
      if (date < weekStart || date > addDays(weekStart, 6)) {
        throw new PlanInputError('date must fall inside the week of weekStart');
      }
      const slotRef = optional(input.slotRef, (v) => text(v, 'slotRef', MAX_ID));
      if (slotRef !== null) {
        await assertRef(
          db
            .select({ id: trainingSlot.id })
            .from(trainingSlot)
            .where(eq(trainingSlot.id, slotRef))
            .limit(1),
          'slotRef does not match a training slot'
        );
      }
      const [row] = await db
        .insert(planSlot)
        .values({
          weekStart,
          date,
          sport: text(input.sport, 'sport', MAX_TEXT),
          slotRef,
          sessionType: optional(input.sessionType, (v) => text(v, 'sessionType', MAX_TEXT)),
          durationS: optional(input.durationS, (v) => wholeSeconds(v, 'durationS')),
          intensity: optional(input.intensity, (v) =>
            enumValue<Intensity>(v, 'intensity', INTENSITIES)
          ),
        })
        .returning();
      return row;
    },

    async slot(slotId: string): Promise<PlanSlotRow | undefined> {
      const [row] = await db.select().from(planSlot).where(eq(planSlot.id, slotId));
      return row;
    },

    async slotsForWeek(weekStart: unknown): Promise<PlanSlotRow[]> {
      return db
        .select()
        .from(planSlot)
        .where(eq(planSlot.weekStart, assertMonday(weekStart)))
        .orderBy(asc(planSlot.date), asc(planSlot.id));
    },

    /**
     * Today's pick: replaces any open pick on `date` with one new slot (GC-41). A `done` pick means
     * it was matched to an activity, so it is refused. Only planned picks are removed, with their
     * forecast and suggestions. Manual slots (not option ids) on the date are left alone.
     */
    async pickToday(
      input: {
        date: unknown;
        sport: unknown;
        sessionType?: unknown;
        durationS?: unknown;
        intensity?: unknown;
      },
      isPickId: IsPickId
    ): Promise<PlanSlotRow> {
      const date = parseDay(input.date, 'date');
      const weekStart = mondayOf(date);
      const values = {
        weekStart,
        date,
        sport: text(input.sport, 'sport', MAX_TEXT),
        sessionType: optional(input.sessionType, (v) => text(v, 'sessionType', MAX_TEXT)),
        durationS: optional(input.durationS, (v) => wholeSeconds(v, 'durationS')),
        intensity: optional(input.intensity, (v) =>
          enumValue<Intensity>(v, 'intensity', INTENSITIES)
        ),
      };
      await planRepo(db).upsertWeek(weekStart);
      return db.transaction(async (tx) => {
        const today = await tx.select().from(planSlot).where(eq(planSlot.date, date));
        if (today.some((row) => row.status === 'done' && isPickId(row.sessionType))) {
          throw new PlanStateError("today's pick is done");
        }
        await deleteSlotRows(
          tx,
          today
            .filter((row) => row.status === 'planned' && isPickId(row.sessionType))
            .map((row) => row.id)
        );
        const [row] = await tx.insert(planSlot).values(values).returning();
        return row;
      });
    },

    /** Removes today's open pick. A `done` pick is refused; no pick is a no-op. */
    async unpickToday(input: unknown, isPickId: IsPickId): Promise<void> {
      const date = parseDay(input, 'date');
      await db.transaction(async (tx) => {
        const rows = (await tx.select().from(planSlot).where(eq(planSlot.date, date))).filter(
          (row) => isPickId(row.sessionType)
        );
        if (rows.length > 0 && rows.every((row) => row.status === 'done')) {
          throw new PlanStateError("today's pick is done; it cannot be removed");
        }
        await deleteSlotRows(
          tx,
          rows.filter((row) => row.status === 'planned').map((row) => row.id)
        );
      });
    },

    /**
     * The pick stored for `date`, planned or done. Skipped and manual slots are ignored, so a skipped
     * row never hides a new pick. Undefined when there is none.
     */
    async pickFor(date: unknown, isPickId: IsPickId): Promise<PlanSlotRow | undefined> {
      const rows = await db
        .select()
        .from(planSlot)
        .where(eq(planSlot.date, parseDay(date, 'date')))
        .orderBy(asc(planSlot.id));
      return rows
        .filter(
          (row) => (row.status === 'planned' || row.status === 'done') && isPickId(row.sessionType)
        )
        .at(-1);
    },

    /**
     * Links each planned pick on `date` to the first activity that day whose family matches the
     * pick's sport, and marks it `done`. Manual slots are not matched. Writes only plan_slot; never
     * touches activities. Returns the number of slots matched. `familyOf` and `isPickId` are passed
     * in so the repo does not import the library.
     */
    async matchDone(
      date: unknown,
      familyOf: (typeKey: string | null) => string | null,
      isPickId: IsPickId
    ): Promise<number> {
      const day = parseDay(date, 'date');
      return db.transaction(async (tx) => {
        const slots = (
          await tx
            .select()
            .from(planSlot)
            .where(and(eq(planSlot.date, day), eq(planSlot.status, 'planned')))
            .orderBy(asc(planSlot.id))
        ).filter((slot) => isPickId(slot.sessionType));
        if (slots.length === 0) return 0;
        const acts = await tx
          .select({ id: activity.id, typeKey: activity.typeKey })
          .from(activity)
          .where(eq(activity.date, day))
          .orderBy(asc(activity.startTime), asc(activity.id));
        let matched = 0;
        for (const slot of slots) {
          const hit = acts.find((a) => familyOf(a.typeKey) === slot.sport);
          if (!hit) continue;
          await tx
            .update(planSlot)
            .set({ status: 'done', activityId: hit.id })
            .where(eq(planSlot.id, slot.id));
          matched++;
        }
        return matched;
      });
    },

    async setSlotStatus(slotId: string, status: unknown): Promise<PlanSlotRow> {
      const value = enumValue<SlotStatus>(status, 'status', SLOT_STATUSES);
      const row = (
        await db.update(planSlot).set({ status: value }).where(eq(planSlot.id, slotId)).returning()
      ).at(0);
      if (!row) throw new PlanNotFoundError('slot id not found');
      return row;
    },

    /** Records the activity that fulfilled a slot and marks the slot `done`. Both ids must exist. */
    async linkActivity(slotId: string, activityId: unknown): Promise<PlanSlotRow> {
      const id = text(activityId, 'activityId', MAX_ID);
      const slot = (
        await db.select({ id: planSlot.id }).from(planSlot).where(eq(planSlot.id, slotId))
      ).at(0);
      if (!slot) throw new PlanNotFoundError('slot id not found');
      await assertRef(
        db.select({ id: activity.id }).from(activity).where(eq(activity.id, id)).limit(1),
        'activityId does not match an activity'
      );
      const [row] = await db
        .update(planSlot)
        .set({ activityId: id, status: 'done' })
        .where(eq(planSlot.id, slotId))
        .returning();
      return row;
    },

    /** Stores a suggestion as `pending`. Never touches the slot. */
    async propose(input: {
      slotId: unknown;
      proposedChange: unknown;
      reason: unknown;
      metricsUsed?: unknown;
    }): Promise<PlanSuggestionRow> {
      const slotId = text(input.slotId, 'slotId', MAX_ID);
      const proposedChange = parsePatch(input.proposedChange);
      const reason = text(input.reason, 'reason', MAX_REASON);
      const metricsUsed = parseMetrics(input.metricsUsed ?? []);
      const slot = (
        await db.select({ id: planSlot.id }).from(planSlot).where(eq(planSlot.id, slotId))
      ).at(0);
      if (!slot) throw new PlanNotFoundError('slot id not found');
      const [row] = await db
        .insert(planSuggestion)
        .values({ slotId, proposedChange, reason, metricsUsed })
        .returning();
      return row;
    },

    /** Pending suggestions for the slots of one week, oldest first. */
    async pending(weekStart: unknown): Promise<PlanSuggestionRow[]> {
      const rows = await db
        .select({ suggestion: planSuggestion })
        .from(planSuggestion)
        .innerJoin(planSlot, eq(planSuggestion.slotId, planSlot.id))
        .where(
          and(eq(planSuggestion.state, 'pending'), eq(planSlot.weekStart, assertMonday(weekStart)))
        )
        .orderBy(asc(planSuggestion.createdAt), asc(planSuggestion.id));
      return rows.map((r) => r.suggestion);
    },

    /**
     * Applies a pending suggestion: changes the slot and stores its previous row for undo. All or nothing.
     * Refuses a `done` slot, since a change would drop its done mark. The patch is not re-checked
     * against the slot's current values. If two suggestions are pending on one slot, the second one
     * applies on top of the first, and its reason and metricsUsed describe the state when it was proposed.
     */
    async apply(id: string): Promise<PlanSuggestionRow> {
      return db.transaction(async (tx) => {
        const suggestion = await suggestionOrThrow(tx, id);
        assertState(suggestion, ['pending']);
        const slot = (
          await tx.select().from(planSlot).where(eq(planSlot.id, suggestion.slotId))
        ).at(0);
        if (!slot) throw new PlanNotFoundError('slot id not found');
        if (slot.status === 'done') {
          throw new PlanStateError('slot is done; a suggestion cannot change it');
        }
        const patch = suggestion.proposedChange;
        const dateChanged = patch.date !== undefined && patch.date !== slot.date;
        await tx
          .update(planSlot)
          .set({ ...patch, ...(dateChanged ? { status: 'moved' as const } : {}) })
          .where(eq(planSlot.id, slot.id));
        return transition(tx, id, 'pending', {
          state: 'applied',
          decidedAt: await nextDecisionTime(tx, slot.id),
          previousSnapshot: slot,
        });
      });
    },

    /** Declines a pending suggestion. The slot is left alone. */
    async keep(id: string): Promise<PlanSuggestionRow> {
      return db.transaction(async (tx) => {
        const suggestion = await suggestionOrThrow(tx, id);
        assertState(suggestion, ['pending']);
        return transition(tx, id, 'pending', { state: 'kept', decidedAt: new Date() });
      });
    },

    /**
     * Returns an applied or kept suggestion to `pending`. Undoing an applied one writes back only the
     * fields its patch changed, plus `status` when apply moved the slot (see `restoreValues`). Later
     * changes such as a linked activity or a new status are kept. Refused while a later applied
     * suggestion exists on the same slot.
     */
    async undo(id: string): Promise<PlanSuggestionRow> {
      return db.transaction(async (tx) => {
        const suggestion = await suggestionOrThrow(tx, id);
        assertState(suggestion, ['applied', 'kept']);
        if (suggestion.state === 'kept') {
          return transition(tx, id, 'kept', { state: 'pending', decidedAt: null });
        }
        if (!suggestion.decidedAt || !suggestion.previousSnapshot) {
          throw new PlanStateError('applied suggestion has no decision or snapshot');
        }
        const later = await tx
          .select({ id: planSuggestion.id })
          .from(planSuggestion)
          .where(
            and(
              eq(planSuggestion.slotId, suggestion.slotId),
              eq(planSuggestion.state, 'applied'),
              gt(planSuggestion.decidedAt, suggestion.decidedAt)
            )
          );
        if (later.length > 0) {
          throw new PlanStateError('a later applied suggestion exists on this slot; undo it first');
        }
        const slot = (
          await tx.select().from(planSlot).where(eq(planSlot.id, suggestion.slotId))
        ).at(0);
        if (!slot) throw new PlanNotFoundError('slot id not found');
        await tx
          .update(planSlot)
          .set(restoreValues(suggestion.proposedChange, suggestion.previousSnapshot, slot))
          .where(eq(planSlot.id, slot.id));
        return transition(tx, id, 'applied', {
          state: 'pending',
          decidedAt: null,
          previousSnapshot: null,
        });
      });
    },

    /** Stores the forecast for a slot (one row per slot) and judges it against `limits`. */
    async recordForecast(
      slotId: string,
      forecast: ForecastInput,
      limits: WeatherLimits
    ): Promise<WeatherForecastRow> {
      if (!(forecast.fetchedAt instanceof Date) || Number.isNaN(forecast.fetchedAt.getTime())) {
        throw new PlanInputError('fetchedAt must be a valid date');
      }
      const tempC = optional(forecast.tempC, (v) => finite(v, 'tempC'));
      const precipMm = optional(forecast.precipMm, (v) => nonNegative(v, 'precipMm'));
      const precipProbPct = optional(forecast.precipProbPct, (v) => {
        const n = nonNegative(v, 'precipProbPct');
        if (n > 100) throw new PlanInputError('precipProbPct must be at most 100');
        return Math.round(n);
      });
      if (!Number.isFinite(limits.minC) || !Number.isFinite(limits.maxC)) {
        throw new PlanInputError('weather limits must be finite numbers');
      }
      if (limits.minC > limits.maxC) throw new PlanInputError('minC must not exceed maxC');
      if (typeof limits.noRain !== 'boolean')
        throw new PlanInputError('noRain must be true or false');
      const slot = (
        await db.select({ id: planSlot.id }).from(planSlot).where(eq(planSlot.id, slotId))
      ).at(0);
      if (!slot) throw new PlanNotFoundError('slot id not found');
      const ok = weatherOk({ tempC, precipMm }, limits);
      const values = {
        slotId,
        fetchedAt: forecast.fetchedAt,
        tempC,
        precipMm,
        precipProbPct,
        ok,
      };
      const [row] = await db
        .insert(weatherForecast)
        .values(values)
        .onConflictDoUpdate({ target: weatherForecast.slotId, set: values })
        .returning();
      return row;
    },

    async forecastFor(slotId: string): Promise<WeatherForecastRow | undefined> {
      const [row] = await db
        .select()
        .from(weatherForecast)
        .where(eq(weatherForecast.slotId, slotId));
      return row;
    },

    /** Forecasts for many slots in one query. Slots without a forecast are absent from the result. */
    async forecastsForSlots(slotIds: readonly string[]): Promise<WeatherForecastRow[]> {
      if (slotIds.length === 0) return [];
      return db
        .select()
        .from(weatherForecast)
        .where(inArray(weatherForecast.slotId, [...slotIds]));
    },

    /** Forecasts older than 6 hours at `now`. The caller decides when to fetch again. */
    async needsRecheck(now: Date): Promise<WeatherForecastRow[]> {
      const rows = await db.select().from(weatherForecast);
      return rows.filter((row) => isStale(row.fetchedAt, now));
    },

    /**
     * Garmin training load per Monday-to-Sunday week, grouped by each activity's local day.
     * Weeks with no activity are omitted. Activities with no load are counted, never as 0.
     */
    async weeklyLoad(from: string, to: string): Promise<WeeklyLoad[]> {
      const rows = await db
        .select({ date: activity.date, trainingLoad: activity.trainingLoad })
        .from(activity)
        .where(
          and(gte(activity.date, parseDay(from, 'from')), lte(activity.date, parseDay(to, 'to')))
        );
      const weeks = new Map<
        string,
        { load: number; known: number; activities: number; missingLoad: number }
      >();
      for (const row of rows) {
        if (row.date === null) continue;
        const weekStart = mondayOf(row.date);
        const w = weeks.get(weekStart) ?? { load: 0, known: 0, activities: 0, missingLoad: 0 };
        w.activities += 1;
        if (row.trainingLoad === null) {
          w.missingLoad += 1;
        } else {
          w.load += row.trainingLoad;
          w.known += 1;
        }
        weeks.set(weekStart, w);
      }
      return [...weeks.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([weekStart, w]) => ({
          weekStart,
          load: w.known > 0 ? w.load : null,
          activities: w.activities,
          missingLoad: w.missingLoad,
        }));
    },
  };
}

function finite(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new PlanInputError(`${field} must be a finite number`);
  }
  return value;
}

function nonNegative(value: unknown, field: string): number {
  const n = finite(value, field);
  if (n < 0) throw new PlanInputError(`${field} must be a non-negative number`);
  return n;
}
