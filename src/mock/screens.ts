/**
 * Sample data for the Plan and Trends screens (GC-33). Today reads stored data (GC-14). Hard-coded to match
 * docs/mockup/index.html. Nothing here comes from Garmin or the database. Each screen shows a
 * "Sample data" note. GC-12 and the sync job replace these with real API responses.
 */
import { series } from './series';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

type Intensity = 'easy' | 'hard' | 'rest';

export interface PlanDay {
  weekday: string;
  dayOfMonth: number;
  fullName: string;
  title: string;
  minutes: number;
  intensity: Intensity;
  zone: string;
  slot: string;
  weather: string;
  weatherRisk: boolean;
}

export const PLAN = {
  subtitle: 'Base build · week 3 of 8',
  tag: 'HALF MARATHON 12 OCT',
  week: [
    {
      weekday: 'Mon',
      dayOfMonth: 18,
      fullName: 'Monday',
      title: 'Strength + mobility',
      minutes: 45,
      intensity: 'easy',
      zone: 'gym',
      slot: '—',
      weather: '☁ 16°',
      weatherRisk: false,
    },
    {
      weekday: 'Tue',
      dayOfMonth: 19,
      fullName: 'Tuesday',
      title: 'Rest',
      minutes: 0,
      intensity: 'rest',
      zone: '',
      slot: '',
      weather: '',
      weatherRisk: false,
    },
    {
      weekday: 'Wed',
      dayOfMonth: 20,
      fullName: 'Wednesday',
      title: 'Intervals 6×800 m',
      minutes: 55,
      intensity: 'hard',
      zone: 'Z4',
      slot: '18:00',
      weather: '🌧 13°',
      weatherRisk: true,
    },
    {
      weekday: 'Thu',
      dayOfMonth: 21,
      fullName: 'Thursday',
      title: 'Easy run',
      minutes: 45,
      intensity: 'easy',
      zone: 'Z2',
      slot: '18:00',
      weather: '☀ 14°',
      weatherRisk: false,
    },
    {
      weekday: 'Fri',
      dayOfMonth: 22,
      fullName: 'Friday',
      title: 'Swim technique',
      minutes: 30,
      intensity: 'easy',
      zone: 'pool',
      slot: '07:00',
      weather: 'indoor',
      weatherRisk: false,
    },
    {
      weekday: 'Sat',
      dayOfMonth: 23,
      fullName: 'Saturday',
      title: 'Long run 16 km',
      minutes: 95,
      intensity: 'easy',
      zone: 'Z2',
      slot: '08:00',
      weather: '🌧 11° 80%',
      weatherRisk: true,
    },
    {
      weekday: 'Sun',
      dayOfMonth: 24,
      fullName: 'Sunday',
      title: 'Rest or swap',
      minutes: 0,
      intensity: 'rest',
      zone: '',
      slot: '08:00',
      weather: '☀ 12° dry',
      weatherRisk: false,
    },
  ] satisfies PlanDay[],
  suggestion: {
    title: 'Suggested change',
    tag: 'WEATHER',
    body: 'Swap Sat long run (80% rain) with Sun rest. Both days are in your preferred slots.',
  },
};

/** Share of planned minutes that are hard, as a whole percent. */
export function hardSharePercent(week: readonly PlanDay[]): number {
  const total = week.reduce((sum, d) => sum + d.minutes, 0);
  if (total === 0) return 0;
  const hard = week.reduce((sum, d) => sum + (d.intensity === 'hard' ? d.minutes : 0), 0);
  return Math.round((hard / total) * 100);
}

export const TRENDS_RANGES = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
] as const;

export const TRENDS_HEADLINES = {
  hrv: { value: '48 ms', delta: '▼ 6% vs baseline', tone: 'bad' },
  vo2: { value: '52', delta: '▲ 1.0', tone: 'ok' },
  load: { value: 'ratio 1.12', delta: 'productive', tone: 'accent' },
  rhr: { value: '54 bpm', delta: '▲ 2', tone: 'warn' },
} as const satisfies Record<string, { value: string; delta: string; tone: Tone }>;

/** Chart series for a range. Same seeds as the mockup, so the shapes match. */
export function trendsSeries(days: number) {
  const ac = series(days, 60, 30, 12, 5);
  const ch = series(days, 55, 6, 4, 9);
  return {
    hrv: series(days, 52, 12, -4, 3),
    vo2: series(days, 51, 0.8, 1.1, 7),
    rhr: series(days, 52, 4, 2, 11),
    acute: ac,
    chronic: ch,
  };
}

export const ACTIVITIES = [
  { icon: '🏃', name: 'Easy run', when: 'Tue · 8.2 km · 5:48/km', stats: 'avg 141 bpm · load 62' },
  {
    icon: '🏊',
    name: 'Pool swim',
    when: 'Mon · 1.2 km · 2:05/100m',
    stats: 'avg 128 bpm · load 38',
  },
  {
    icon: '🏃',
    name: 'Tempo intervals',
    when: 'Sun · 10.4 km · 5:05/km',
    stats: 'avg 164 bpm · load 118',
  },
  { icon: '🚴', name: 'Ride', when: 'Sat · 32 km · 24.1 km/h', stats: 'avg 136 bpm · load 74' },
] as const;
