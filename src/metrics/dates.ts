/** Calendar-day helpers on `YYYY-MM-DD` strings. UTC arithmetic, so DST never shifts a day. */

import { addDays as addDayKey } from '@/db/repos/day';

const DAY_MS = 86_400_000;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function toMs(day: string): number {
  const m = DAY.exec(day);
  if (!m) throw new RangeError(`Invalid day: ${day}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new RangeError(`Invalid day: ${day}`);
  }
  return ms;
}

/** Keeps this module's RangeError contract (`Invalid day: …`); the arithmetic is the shared day.ts one. */
export function addDays(day: string, n: number): string {
  toMs(day);
  return addDayKey(day, n);
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** The `n` days ending at `end`, inclusive, oldest first. */
export function lastDays(end: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));
}
