/**
 * Pure formatters for the Today screen (GC-14), in the style of `src/you/format.ts`.
 * No `db` or `garmin` imports: this file is safe for any layer to load.
 */

/** Tone of a change: `ok` is an improvement, `warn` a drift the other way, `neutral` no change. */
export type DeltaTone = 'ok' | 'warn' | 'neutral';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Milliseconds, rounded: `48 ms`. `—` when there is no value. */
export function formatMs(value: number | null): string {
  return value === null ? '—' : `${Math.round(value)} ms`;
}

/** Beats per minute, rounded: `54 bpm`. */
export function formatBpm(value: number | null): string {
  return value === null ? '—' : `${Math.round(value)} bpm`;
}

/** Duration from seconds as hours and minutes: `7h12`. `—` when there is no value. */
export function formatHoursMinutes(seconds: number | null): string {
  if (seconds === null) return '—';
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h${pad2(minutes % 60)}`;
}

/** Clock time as `HH:MM` from the UTC getters: `23:40`. `—` when there is no value. */
export function formatClock(ms: number | null): string {
  if (ms === null) return '—';
  const d = new Date(ms);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Minutes of the clock time counted from 12:00, in `0..1439`: 12:00 is 0, 00:00 is 720. */
export function minutesFromNoon(ms: number): number {
  const d = new Date(ms);
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  return (((minutes - 720) % 1440) + 1440) % 1440;
}

/** Percent, rounded and unsigned: `6%`. */
export function formatPercent(value: number): string {
  return `${Math.round(Math.abs(value))}%`;
}

/**
 * Change with a direction arrow and a suffix: `▼ 3 vs baseline`, `▲ 1 in 30 d`. A change that
 * rounds to zero reads `no change …`. Returns `''` when there is no comparison.
 */
export function formatDelta(delta: number | null, suffix: string, unit = ''): string {
  if (delta === null) return '';
  const rounded = Math.round(delta);
  if (rounded === 0) return `no change ${suffix}`;
  // Stryker disable next-line EqualityOperator: rounded is never 0 here (returned above), so >= is the same
  const arrow = rounded > 0 ? '▲' : '▼';
  const u = unit ? ` ${unit}` : '';
  return `${arrow} ${Math.abs(rounded)}${u} ${suffix}`;
}

/**
 * Tone for a change. `higherIsBetter` is true for HRV and false for resting HR. A change that
 * rounds to zero, or has no comparison, is `neutral`.
 */
export function deltaTone(delta: number | null, higherIsBetter: boolean): DeltaTone {
  if (delta === null || Math.round(delta) === 0) return 'neutral';
  // Stryker disable next-line EqualityOperator: delta is never 0 here (rounds to 0 and returned above)
  return delta > 0 === higherIsBetter ? 'ok' : 'warn';
}
