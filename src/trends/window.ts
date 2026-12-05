// Local-day window helpers. Uses local getters (not UTC) so a reading taken late in the
// evening lands on the owner's calendar day.

const pad = (n: number): string => String(n).padStart(2, '0');

export function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Shifts a YYYY-MM-DD key by whole days. Noon avoids DST-midnight gaps.
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return localDay(new Date(y, m - 1, d + n, 12));
}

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
