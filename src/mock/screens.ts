/**
 * Sample data for the Trends screen (GC-33). Plan reads stored data (GC-16) and Today reads stored data (GC-14).
 * Hard-coded to match docs/mockup/index.html. Nothing here comes from Garmin or the database. The screen
 * shows a "Sample data" note. GC-12 and the sync job replace these with real API responses.
 */
import { series } from './series';

export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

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
