import { addDays } from './window';

export type HrvDay = { date: string; value: number | null };
export type HrvSeries = {
  days: HrvDay[];
  coverage: { withReadings: number; days: number };
  band: { low: number; high: number; n: number } | null;
  latest: { date: string; value: number } | null;
};

const BAND_DAYS = 28;
const BAND_MIN_READINGS = 14;

export function buildHrvSeries(input: {
  from: string;
  to: string;
  rows: ReadonlyArray<{ date: string; hrvLastNight: number | null }>;
}): HrvSeries {
  const { from, to, rows } = input;

  // Non-null readings keyed by date. Input order does not matter.
  const byDate = new Map<string, number>();
  for (const row of rows) {
    if (row.hrvLastNight !== null) byDate.set(row.date, row.hrvLastNight);
  }

  // Day sequence from..to inclusive, oldest first.
  const days: HrvDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    days.push({ date, value: byDate.get(date) ?? null });
  }

  const withReadings = days.filter((d) => d.value !== null).length;

  // Latest reading in range: scan from the newest day backwards.
  let latest: HrvSeries['latest'] = null;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (day.value !== null) {
      latest = { date: day.date, value: day.value };
      break;
    }
  }

  // Band reads the fixed 28-day window ending at `to`, regardless of `from`.
  const bandStart = addDays(to, -(BAND_DAYS - 1));
  const values: number[] = [];
  for (const [date, value] of byDate) {
    if (date >= bandStart && date <= to) values.push(value);
  }
  const n = values.length;
  let band: HrvSeries['band'] = null;
  if (n >= BAND_MIN_READINGS) {
    const mean = values.reduce((sum, v) => sum + v, 0) / n;
    const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1);
    const sd = Math.sqrt(variance);
    band = { low: mean - sd, high: mean + sd, n };
  }

  return {
    days,
    coverage: { withReadings, days: days.length },
    band,
    latest,
  };
}
