import type { Db } from '@/db/client';
import { DEFAULT_WEATHER_LIMITS, weatherOk, type WeatherLimits } from '@/db/repos/plan-rules';
import { planRepo } from '@/db/repos/plan';
import { youProfileRepo } from '@/db/repos/you-profile';
import { settingsRepo } from '@/db/repos/settings';
import type { Intensity, PlanSlotRow, PlanSuggestionRow } from '@/db/schema';
import { weekDays, weekRangeLabel, neighbourWeeks } from './week';

export interface PlanSession {
  id: string;
  date: string;
  sport: string;
  sessionType: string | null;
  /** Minutes, rounded down. Null when the slot has no duration. */
  minutes: number | null;
  intensity: Intensity | null;
  status: PlanSlotRow['status'];
  done: boolean;
  /** Only set when a stored forecast exists for the slot (GC-15 provides it). */
  forecast: { ok: boolean | null } | null;
}

interface PlanDay {
  date: string;
  sessions: PlanSession[];
}

interface PlanSuggestionView {
  id: string;
  slotId: string;
  reason: string;
}

export interface PlanState {
  weekStart: string;
  weekRange: string;
  prevWeek: string;
  nextWeek: string;
  selectedDay: string;
  days: PlanDay[];
  /** Planned minutes per day, Mon..Sun. Null-duration sessions count as 0 here. */
  dayMinutes: number[];
  totalMinutes: number;
  /** Share of minutes that are "easy" (easy + moderate), 0–100, or null when no minutes have an intensity. */
  easyPercent: number | null;
  goal: { event: string; date: string } | null;
  pendingSuggestions: PlanSuggestionView[];
  weatherLimits: WeatherLimits;
}

/** Whole minutes from stored seconds. Null when there is no duration or it rounds to 0. */
function toMinutes(durationS: number | null): number | null {
  if (durationS === null) return null;
  const minutes = Math.floor(durationS / 60);
  return minutes === 0 ? null : minutes;
}

/**
 * Product call (GC-16): moderate counts as easy in the 80/20 split, so only hard is "hard".
 * Null-duration or null-intensity sessions are excluded from both sides.
 */
export function easyShare(sessions: readonly PlanSession[]): number | null {
  let easy = 0;
  let hard = 0;
  for (const s of sessions) {
    if (s.minutes === null || s.intensity === null) continue;
    if (s.intensity === 'hard') hard += s.minutes;
    else easy += s.minutes;
  }
  const total = easy + hard;
  if (total === 0) return null;
  return Math.round((easy / total) * 100);
}

/** The forecast verdict for a slot, judged against the stored limits. Null when no forecast exists. */
function forecastBadge(
  row: { tempC: number | null; precipMm: number | null; precipProbPct: number | null } | undefined,
  limits: WeatherLimits
): { ok: boolean | null } | null {
  if (!row) return null;
  return { ok: weatherOk(row, limits) };
}

function toSession(
  slot: PlanSlotRow,
  forecast:
    { tempC: number | null; precipMm: number | null; precipProbPct: number | null } | undefined,
  limits: WeatherLimits
): PlanSession {
  return {
    id: slot.id,
    date: slot.date,
    sport: slot.sport,
    sessionType: slot.sessionType,
    // 0 minutes means "no duration", same as null: it must not show as "0 min".
    minutes: toMinutes(slot.durationS),
    intensity: slot.intensity,
    status: slot.status,
    done: slot.status === 'done',
    forecast: forecastBadge(forecast, limits),
  };
}

export interface PlanStateInput {
  weekStart: string;
  selectedDay: string;
  now: Date;
}

/** Builds the Plan screen state for one week. Reads only; no writes. */
export async function getPlanState(db: Db, input: PlanStateInput): Promise<PlanState> {
  const repo = planRepo(db);
  const [slots, pending, goal, limits] = await Promise.all([
    repo.slotsForWeek(input.weekStart),
    repo.pending(input.weekStart),
    youProfileRepo(db).activeGoal(),
    settingsRepo(db).get('weather.limits'),
  ]);
  const resolvedLimits = limits ?? DEFAULT_WEATHER_LIMITS;

  const forecastRows = await repo.forecastsForSlots(slots.map((slot) => slot.id));
  const forecasts = new Map(forecastRows.map((row) => [row.slotId, row]));

  const days = weekDays(input.weekStart).map((date) => ({
    date,
    sessions: slots
      .filter((slot) => slot.date === date)
      .map((slot) => toSession(slot, forecasts.get(slot.id), resolvedLimits)),
  }));
  const sessions = days.flatMap((d) => d.sessions);
  const dayMinutes = days.map((d) => d.sessions.reduce((sum, s) => sum + (s.minutes ?? 0), 0));
  const { prev, next } = neighbourWeeks(input.weekStart);

  return {
    weekStart: input.weekStart,
    weekRange: weekRangeLabel(input.weekStart),
    prevWeek: prev,
    nextWeek: next,
    selectedDay: input.selectedDay,
    days,
    dayMinutes,
    totalMinutes: dayMinutes.reduce((sum, m) => sum + m, 0),
    easyPercent: easyShare(sessions),
    goal: goal ? { event: goal.event, date: goal.date } : null,
    pendingSuggestions: pending.map(toSuggestionView),
    weatherLimits: resolvedLimits,
  };
}

function toSuggestionView(row: PlanSuggestionRow): PlanSuggestionView {
  return { id: row.id, slotId: row.slotId, reason: row.reason };
}
