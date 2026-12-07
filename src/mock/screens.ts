/**
 * Sample data for the Trends screen (GC-33). Plan reads stored data (GC-16) and Today reads stored data (GC-14).
 * Hard-coded to match docs/mockup/index.html. Nothing here comes from Garmin or the database. The screen
 * shows a "Sample data" note. GC-12 and the sync job replace these with real API responses.
 */
export type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral';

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
