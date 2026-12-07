// Local-day window helpers. Uses local getters (not UTC) so a reading taken late in the
// evening lands on the owner's calendar day.

import { addDays } from '@/db/repos/day';

const pad = (n: number): string => String(n).padStart(2, '0');

export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export { addDays };

export function windowFor(
  today: Date,
  days: number
): { from: string; to: string; readFrom: string } {
  const to = localDay(today);
  const from = addDays(to, -(days - 1));
  const bandStart = addDays(to, -27);
  // Keys are YYYY-MM-DD, so string order equals date order.
  const readFrom = from < bandStart ? from : bandStart;
  return { from, to, readFrom };
}
