import { addDays } from '@/metrics/dates';
import type { Evidence } from '@/metrics/types';
import type { Intensity } from '../library/classify';
import type { Template } from '../library/library';
import { templateLabels } from '../library/name';
import { isIndoor, isOutdoor } from '../library/sport';
import { levelRank, type Ceiling } from './ceiling';
import type { ExploreEntry, RecentFact } from './explore';
import { trimPhases, type SessionPhase } from './phases';
import { classifyDay, type DayVerdict, type WeatherContext } from './weather';

/** Maximum number of library sessions offered per day. */
export const LIBRARY_OPTION_LIMIT = 3;

/** Which families the weather favours: `indoor` on a wet or extreme today, `outdoor` on a dry today before a wet tomorrow. */
type WeatherPrefer = 'indoor' | 'outdoor';

export interface TrainingSlotLike {
  weekday: number;
  start: string;
  end: string;
  active: boolean;
}

export interface TodayOption {
  /** Template key for library options, catalog key for explore, `rest` for rest. Stable across refreshes. */
  id: string;
  source: 'library' | 'explore' | 'rest';
  family: string;
  label: string;
  intensity: Intensity | 'rest';
  durationS: number | null;
  reason: string;
  evidence: Evidence[];
  /** Explore only: warm-up, main, cool-down trimmed to `durationS`. Library and rest omit it. */
  phases?: SessionPhase[];
}

export interface TodayOptionsInput {
  library: readonly Template[];
  ceiling: Ceiling;
  explore: ExploreEntry;
  /** Local day (YYYY-MM-DD) the options are for. */
  today: string;
  trainingSlots: readonly TrainingSlotLike[];
  /** Recent sessions, used only to find yesterday's family for variety. */
  recentActivities: readonly RecentFact[];
  weather?: WeatherContext;
}

/** A library template that fits the ceiling, with its duration clamped. */
interface Candidate {
  template: Template;
  durationS: number;
}

interface RankContext {
  ceilingMax: Ceiling['max'];
  yesterdayFamily: string | null;
  /** Length of today's active training slot in seconds, or `null` when there is none. */
  slotS: number | null;
  /** Set by the weather plan. `null` = no weather effect (missing forecast or dry days). */
  weatherPrefer: WeatherPrefer | null;
}

/** One ranking step: negative means `a` comes first. Steps run in order; the first non-zero decides. */
type Ranker = (a: Candidate, b: Candidate, ctx: RankContext) => number;

function fitsSlot(c: Candidate, ctx: RankContext): number {
  if (ctx.slotS === null) return 0;
  return c.durationS <= ctx.slotS ? 0 : 1;
}

/**
 * Ranking, in order: closest to the ceiling; fits today's slot (when there is one); differs from
 * yesterday's family; least recently done; key as the last tie-breaker. Pluggable: add or reorder here.
 */
export const RANKERS: readonly Ranker[] = [
  // Weather first: the candidates are already filtered by the ceiling, so this only reorders within them.
  (a, b, ctx) => {
    if (ctx.weatherPrefer === null) return 0;
    const fits = ctx.weatherPrefer === 'indoor' ? isIndoor : isOutdoor;
    return Number(!fits(a.template.family)) - Number(!fits(b.template.family));
  },
  (a, b, ctx) => {
    // Distance below the ceiling: smaller is closer. Ascending sort puts the closest first.
    const distA = levelRank(ctx.ceilingMax) - levelRank(a.template.intensity);
    const distB = levelRank(ctx.ceilingMax) - levelRank(b.template.intensity);
    return distA - distB;
  },
  (a, b, ctx) => fitsSlot(a, ctx) - fitsSlot(b, ctx),
  (a, b, ctx) =>
    Number(a.template.family === ctx.yesterdayFamily) -
    Number(b.template.family === ctx.yesterdayFamily),
  (a, b) => a.template.lastDone.localeCompare(b.template.lastDone),
  (a, b) => a.template.key.localeCompare(b.template.key),
];

function rankCompare(a: Candidate, b: Candidate, ctx: RankContext): number {
  for (const ranker of RANKERS) {
    const d = ranker(a, b, ctx);
    if (d !== 0) return d;
  }
  return 0;
}

/** Weekday of a local day, Mon=1 .. Sun=7, computed from the calendar date only (no clock). */
export function isoWeekday(day: string): number {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return dow === 0 ? 7 : dow;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Length in seconds of the first active training slot on `today`, or `null` when there is none. */
export function slotSecondsOn(today: string, slots: readonly TrainingSlotLike[]): number | null {
  const wd = isoWeekday(today);
  const slot = slots.find((s) => s.active && s.weekday === wd);
  if (!slot) return null;
  return Math.max(0, toMinutes(slot.end) - toMinutes(slot.start)) * 60;
}

function clampDuration(durationS: number, ceiling: Ceiling): number {
  return ceiling.maxDurationS !== null ? Math.min(durationS, ceiling.maxDurationS) : durationS;
}

function libraryEvidence(t: Template): Evidence[] {
  return [
    {
      metric: 'library_sessions',
      from: t.lastDone,
      to: t.lastDone,
      value: t.count,
      unit: 'sessions',
      n: t.count,
    },
    {
      metric: 'median_duration',
      from: t.lastDone,
      to: t.lastDone,
      value: t.medianDurationS / 60,
      unit: 'min',
      n: t.count,
    },
  ];
}

interface WeatherPlan {
  prefer: WeatherPrefer;
  verdict: DayVerdict;
  /** Note for one family, or `null` when the weather says nothing about it. */
  note: (family: string) => string | null;
}

function stayInHeadline(v: DayVerdict): string {
  return v.kind === 'wet'
    ? // Stryker disable next-line StringLiteral: a wet verdict always has exactly one cause, so the separator never shows
      `Raining or likely rain today (${v.causes.join(', ')}), stay in.`
    : `Extreme weather today (${v.causes.join(', ')}), stay in.`;
}

/**
 * What the forecast changes for today. Wet or extreme today prefers indoor families. A dry today
 * before a wet tomorrow prefers outdoor families. Returns `null` when the forecast changes nothing.
 */
export function weatherPlan(w: WeatherContext | undefined): WeatherPlan | null {
  if (!w?.today) return null;
  const today = classifyDay(w.today, w.limits);
  if (today.kind !== 'dry') {
    const headline = stayInHeadline(today);
    return {
      prefer: 'indoor',
      verdict: today,
      note: (family) =>
        isIndoor(family)
          ? `${headline} Indoor option.`
          : isOutdoor(family)
            ? `${headline} Outdoor, ranked lower.`
            : null,
    };
  }
  if (!w.tomorrow) return null;
  const tomorrow = classifyDay(w.tomorrow, w.limits);
  if (tomorrow.kind === 'dry') return null;
  const headline = `Dry today, ${tomorrow.kind} tomorrow (${tomorrow.causes.join(', ')}): good day for outdoor work.`;
  return {
    prefer: 'outdoor',
    verdict: tomorrow,
    note: (family) => (isOutdoor(family) ? headline : null),
  };
}

/**
 * The weather note for the explore pick. Explore is one pick, not a ranking, so the library's
 * "ranked lower" wording does not apply. An outdoor pick on a wet day means no indoor explore fits.
 */
function exploreWeatherNote(plan: WeatherPlan | null, family: string): string | null {
  if (!plan) return null;
  if (plan.prefer === 'indoor' && isOutdoor(family)) {
    return `${stayInHeadline(plan.verdict)} No indoor explore session fits your ceiling.`;
  }
  return plan.note(family);
}

/**
 * Builds today's options: rest, up to `LIBRARY_OPTION_LIMIT` library sessions that fit the ceiling,
 * and exactly one explore session. Output never exceeds the ceiling. Pure: no clock, no database.
 */
export function todayOptions(input: TodayOptionsInput): TodayOption[] {
  const { ceiling, today } = input;
  const yesterday = addDays(today, -1);
  const yesterdayFamily = input.recentActivities.find((r) => r.date === yesterday)?.family ?? null;
  const plan = weatherPlan(input.weather);
  const ctx: RankContext = {
    ceilingMax: ceiling.max,
    yesterdayFamily,
    slotS: slotSecondsOn(today, input.trainingSlots),
    weatherPrefer: plan?.prefer ?? null,
  };

  const labels = templateLabels(input.library);
  // A rest ceiling ranks below every intensity, so the level filter already leaves nothing.
  const candidates: Candidate[] = input.library
    .filter((t) => levelRank(t.intensity) <= levelRank(ceiling.max))
    .filter((t) => !(ceiling.impactFlush && t.family === 'run'))
    .map((t) => ({ template: t, durationS: clampDuration(t.medianDurationS, ceiling) }))
    .sort((a, b) => rankCompare(a, b, ctx));

  const libraryOptions: TodayOption[] = candidates.slice(0, LIBRARY_OPTION_LIMIT).map((c) => {
    const t = c.template;
    const note = plan?.note(t.family) ?? null;
    return {
      id: t.key,
      source: 'library',
      family: t.family,
      label: labels.get(t.key) ?? t.key,
      intensity: t.intensity,
      durationS: c.durationS,
      reason: `Done ${t.count} times in the last year, last on ${t.lastDone}. Fits the ${ceiling.max} ceiling.${note ? ` ${note}` : ''}`,
      evidence: [
        ...libraryEvidence(t),
        ...ceiling.reasons,
        ...(note && plan ? plan.verdict.evidence : []),
      ],
    };
  });

  const e = input.explore;
  const exploreNote = exploreWeatherNote(plan, e.family);
  const exploreDurationS = clampDuration(e.durationS, ceiling);
  const exploreOption: TodayOption = {
    id: e.key,
    source: 'explore',
    family: e.family,
    label: e.label,
    intensity: e.intensity,
    durationS: exploreDurationS,
    phases: trimPhases(e.phases, exploreDurationS),
    reason: exploreNote ? `${exploreNote} ${e.why}` : e.why,
    evidence: [...ceiling.reasons, ...(exploreNote && plan ? plan.verdict.evidence : [])],
  };

  const restOption: TodayOption = {
    id: 'rest',
    source: 'rest',
    family: 'rest',
    label: 'Rest',
    intensity: 'rest',
    durationS: null,
    reason:
      ceiling.causes.length > 0
        ? `Rest is always an option. Today's limits: ${ceiling.causes.join(', ')}.`
        : 'Rest is always an option.',
    evidence: ceiling.reasons,
  };

  const restFirst = ceiling.max === 'rest' || ceiling.alert;
  return restFirst
    ? [restOption, ...libraryOptions, exploreOption]
    : [...libraryOptions, exploreOption, restOption];
}
