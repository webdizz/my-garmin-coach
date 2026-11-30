import { addDays } from '@/metrics/dates';
import type { Evidence } from '@/metrics/types';
import type { Intensity } from '../library/classify';
import type { Template } from '../library/library';
import { templateLabels } from '../library/name';
import { levelRank, type Ceiling } from './ceiling';
import type { ExploreEntry, RecentFact } from './explore';

/** Maximum number of library sessions offered per day. */
export const LIBRARY_OPTION_LIMIT = 3;

/** Opaque weather input from GC-15. Typed now so the signature is stable; not used yet. */
type WeatherContext = Readonly<Record<string, unknown>>;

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

/**
 * Builds today's options: rest, up to `LIBRARY_OPTION_LIMIT` library sessions that fit the ceiling,
 * and exactly one explore session. Output never exceeds the ceiling. Pure: no clock, no database.
 */
export function todayOptions(input: TodayOptionsInput): TodayOption[] {
  const { ceiling, today } = input;
  const yesterday = addDays(today, -1);
  const yesterdayFamily = input.recentActivities.find((r) => r.date === yesterday)?.family ?? null;
  const ctx: RankContext = {
    ceilingMax: ceiling.max,
    yesterdayFamily,
    slotS: slotSecondsOn(today, input.trainingSlots),
  };

  const labels = templateLabels(input.library);
  const candidates: Candidate[] =
    ceiling.max === 'rest'
      ? []
      : input.library
          .filter((t) => levelRank(t.intensity) <= levelRank(ceiling.max))
          .map((t) => ({ template: t, durationS: clampDuration(t.medianDurationS, ceiling) }))
          .sort((a, b) => rankCompare(a, b, ctx));

  const libraryOptions: TodayOption[] = candidates.slice(0, LIBRARY_OPTION_LIMIT).map((c) => {
    const t = c.template;
    return {
      id: t.key,
      source: 'library',
      family: t.family,
      label: labels.get(t.key) ?? t.key,
      intensity: t.intensity,
      durationS: c.durationS,
      reason: `Done ${t.count} times in the last year, last on ${t.lastDone}. Fits the ${ceiling.max} ceiling.`,
      evidence: [...libraryEvidence(t), ...ceiling.reasons],
    };
  });

  const e = input.explore;
  const exploreOption: TodayOption = {
    id: e.key,
    source: 'explore',
    family: e.family,
    label: e.label,
    intensity: e.intensity,
    durationS: clampDuration(e.durationS, ceiling),
    reason: e.why,
    evidence: ceiling.reasons,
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
