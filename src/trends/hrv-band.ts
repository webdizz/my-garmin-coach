import type { Point } from '@/db/repos/bucket';
import { addDays } from './window';

export type Band = { low: number; high: number; n: number };

export const BAND_DAYS = 28;
export const BAND_MIN_READINGS = 14;

/** Mean +/- one sample sd over the BAND_DAYS daily values ending on endDay (inclusive). */
export function bandAt(daily: Point[], endDay: string): Band | null {
  const bandStart = addDays(endDay, -(BAND_DAYS - 1));
  const values: number[] = [];
  for (const p of daily) {
    if (p.value !== null && p.date >= bandStart && p.date <= endDay) values.push(p.value);
  }
  const n = values.length;
  if (n < BAND_MIN_READINGS) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / n;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  return { low: mean - sd, high: mean + sd, n };
}
