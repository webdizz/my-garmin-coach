import type { Db } from '@/db/client';
import { addDays } from '@/db/repos/day';
import { activityRepo } from '@/db/repos/activity';
import { DEFAULT_WEATHER_LIMITS, type WeatherLimits } from '@/db/repos/plan-rules';
import { planRepo } from '@/db/repos/plan';
import { youProfileRepo } from '@/db/repos/you-profile';
import { settingsRepo } from '@/db/repos/settings';
import type { ActivityRow, Intensity, PlanSlotRow, PlanSuggestionRow } from '@/db/schema';
import { intensityOfRow } from './library/library';
import { sportFamily } from './library/sport';
import { localDay } from '@/you/state';
import { isPickOptionId } from './pick-id';
import { weekDays, weekRangeLabel, neighbourWeeks } from './week';

/** One real Garmin activity, as the week strip and day list show it. */
export interface PlanActivity {
  id: string;
  typeKey: string | null;
  family: string | null;
  /** Whole minutes, rounded down. Null when there is no duration or it rounds to 0. */
  minutes: number | null;
  distanceKm: number | null;
  /** Classified from heart-rate zones and training effect. Null when neither is available. */
  intensity: Intensity | null;
  /** True when a pick was matched to this activity (log only; the activity is shown either way). */
  matchedPick: boolean;
}

interface PlanDay {
  date: string;
  activities: PlanActivity[];
}

/** The pick stored for today, planned or done. Shown even when its id is no longer offered. */
interface TodayPick {
  /** The option id the pick was made from (stored in `sessionType`). */
  id: string | null;
  slotId: string;
  status: PlanSlotRow['status'];
  family: string;
  minutes: number | null;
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
  today: string;
  days: PlanDay[];
  /** Recorded minutes per day, Mon..Sun. Activities with no duration count as 0 here. */
  dayMinutes: number[];
  /** Easy share per day, Mon..Sun, 0–100 (same rounding as easyPercent), or null when no minutes of that day have an intensity. Hard share is 100 minus this. */
  dayEasyPercent: (number | null)[];
  totalMinutes: number;
  /** Share of minutes that are "easy" (easy + moderate), 0–100, or null when no minutes have an intensity. */
  easyPercent: number | null;
  todayPick: TodayPick | null;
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
 * Product call (GC-16, kept in GC-41): moderate counts as easy in the 80/20 split, so only hard is
 * "hard". Activities with no minutes or no intensity are left out of both sides.
 */
export function easyShare(
  activities: readonly Pick<PlanActivity, 'minutes' | 'intensity'>[]
): number | null {
  let easy = 0;
  let hard = 0;
  for (const a of activities) {
    if (a.minutes === null || a.intensity === null) continue;
    if (a.intensity === 'hard') hard += a.minutes;
    else easy += a.minutes;
  }
  const total = easy + hard;
  if (total === 0) return null;
  return Math.round((easy / total) * 100);
}

function toActivity(row: ActivityRow, matchedIds: ReadonlySet<string>): PlanActivity {
  return {
    id: row.id,
    typeKey: row.typeKey,
    family: sportFamily(row.typeKey),
    minutes: toMinutes(row.durationS),
    distanceKm: row.distanceM === null ? null : Math.round(row.distanceM / 100) / 10,
    intensity: intensityOfRow(row),
    matchedPick: matchedIds.has(row.id),
  };
}

function toTodayPick(slot: PlanSlotRow): TodayPick {
  return {
    id: slot.sessionType,
    slotId: slot.id,
    status: slot.status,
    family: slot.sport,
    minutes: toMinutes(slot.durationS),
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
  const today = localDay(input.now);
  const weekEnd = addDays(input.weekStart, 6);
  const [activities, slots, pending, goal, limits, pick] = await Promise.all([
    activityRepo(db).range(input.weekStart, weekEnd),
    repo.slotsForWeek(input.weekStart),
    repo.pending(input.weekStart),
    youProfileRepo(db).activeGoal(),
    settingsRepo(db).get('weather.limits'),
    repo.pickFor(today, isPickOptionId),
  ]);
  const resolvedLimits = limits ?? DEFAULT_WEATHER_LIMITS;
  const matchedIds = new Set(
    slots
      .filter((s) => s.status === 'done')
      .map((s) => s.activityId)
      .filter((id): id is string => Boolean(id))
  );

  const days = weekDays(input.weekStart).map((date) => ({
    date,
    activities: activities.filter((a) => a.date === date).map((a) => toActivity(a, matchedIds)),
  }));
  const all = days.flatMap((d) => d.activities);
  const dayMinutes = days.map((d) => d.activities.reduce((sum, a) => sum + (a.minutes ?? 0), 0));
  const dayEasyPercent = days.map((d) => easyShare(d.activities));
  const { prev, next } = neighbourWeeks(input.weekStart);
  const todayInWeek = today >= input.weekStart && today <= weekEnd;

  return {
    weekStart: input.weekStart,
    weekRange: weekRangeLabel(input.weekStart),
    prevWeek: prev,
    nextWeek: next,
    selectedDay: input.selectedDay,
    today,
    days,
    dayMinutes,
    dayEasyPercent,
    totalMinutes: dayMinutes.reduce((sum, m) => sum + m, 0),
    easyPercent: easyShare(all),
    todayPick: todayInWeek && pick ? toTodayPick(pick) : null,
    goal: goal ? { event: goal.event, date: goal.date } : null,
    pendingSuggestions: pending.map(toSuggestionView),
    weatherLimits: resolvedLimits,
  };
}

function toSuggestionView(row: PlanSuggestionRow): PlanSuggestionView {
  return { id: row.id, slotId: row.slotId, reason: row.reason };
}
