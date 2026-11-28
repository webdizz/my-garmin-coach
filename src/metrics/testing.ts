import { addDays } from './dates';
import type { DailyPoint } from './types';

/** Synthetic series for tests: `values[i]` is the value on `start + i` days. `null` is a missing day. */
export function series(start: string, values: (number | null)[]): DailyPoint[] {
  return values.map((value, i) => ({ date: addDays(start, i), value }));
}
