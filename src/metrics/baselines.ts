import { addDays, lastDays } from './dates';
import type { Baseline, DailyPoint } from './types';

export interface BaselineOptions {
  days?: number;
  minSamples?: number;
  reducer?: (values: number[]) => number;
}

/** Non-null values on the given days, oldest first. If a day repeats in `series`, the last entry wins. */
export function pointsOn(series: DailyPoint[], days: string[]): { date: string; value: number }[] {
  const byDate = new Map<string, number | null>();
  for (const p of series) byDate.set(p.date, p.value);
  const out: { date: string; value: number }[] = [];
  for (const date of days) {
    const value = byDate.get(date);
    if (typeof value === 'number' && Number.isFinite(value)) out.push({ date, value });
  }
  return out;
}

export function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Median of `values`; sorts a copy, never mutates the input. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Mean of the `days` days before `asOf` (`asOf` itself excluded), or `null` when fewer than
 * `minSamples` of them have a value.
 */
export function baseline(
  series: DailyPoint[],
  asOf: string,
  { days = 7, minSamples = 4, reducer = mean }: BaselineOptions = {}
): Baseline | null {
  const window = lastDays(addDays(asOf, -1), days);
  const pts = pointsOn(series, window);
  if (pts.length < minSamples || pts.length === 0) return null;
  return {
    value: reducer(pts.map((p) => p.value)),
    n: pts.length,
    from: window[0],
    to: window[window.length - 1],
  };
}

export interface RestingHrBand {
  low: number;
  high: number;
  n: number;
}

/** Min-max of the 7 days before `asOf` (`asOf` excluded); `null` under 4 readings. */
export function restingHrBand(series: DailyPoint[], asOf: string): RestingHrBand | null {
  const pts = pointsOn(series, lastDays(addDays(asOf, -1), 7));
  if (pts.length < 4) return null;
  const values = pts.map((p) => p.value);
  return { low: Math.min(...values), high: Math.max(...values), n: pts.length };
}

export interface Deviation {
  absolute: number;
  /** Percent of the baseline. `null` when the baseline is 0. */
  percent: number | null;
}

export function deviation(current: number, base: number): Deviation {
  const absolute = current - base;
  return { absolute, percent: base === 0 ? null : (absolute / base) * 100 };
}

type Direction = 'up' | 'flat' | 'down';

export interface Trend {
  /** Least-squares slope in metric units per day. */
  slope: number;
  direction: Direction;
  n: number;
}

/**
 * Slope over the `days` days ending at `asOf`. `flatBelow` is the absolute slope (units per day)
 * under which the trend counts as flat. Needs at least 3 samples, otherwise `null`.
 */
export function trend(
  series: DailyPoint[],
  asOf: string,
  days: number,
  flatBelow: number
): Trend | null {
  const window = lastDays(asOf, days);
  const pts = pointsOn(series, window).map((p) => ({
    x: window.indexOf(p.date),
    y: p.value,
  }));
  if (pts.length < 3) return null;
  const mx = mean(pts.map((p) => p.x));
  const my = mean(pts.map((p) => p.y));
  const num = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const slope = num / den;
  const direction: Direction = Math.abs(slope) < flatBelow ? 'flat' : slope > 0 ? 'up' : 'down';
  return { slope, direction, n: pts.length };
}
