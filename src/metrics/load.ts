import { daysBetween, lastDays } from './dates';
import type { ActivityLoad, Evidence, LoadBand, LoadResult } from './types';

const ACUTE_DAYS = 7;
export const CHRONIC_DAYS = 28;
const MIN_HISTORY_DAYS = 14;

export function loadBand(ratio: number): LoadBand {
  if (ratio < 0.8) return 'low';
  if (ratio <= 1.3) return 'optimal';
  if (ratio <= 1.5) return 'high';
  return 'very_high';
}

/**
 * Acute (last 7 days) over chronic weekly Garmin training load.
 * History is the span from the earliest activity to `asOf`, capped at 28 days.
 * Chronic is the 28-day sum scaled by the weeks of history actually available,
 * so a short history is not read as a low chronic load (which would fake a spike).
 */
export function trainingLoad(activities: ActivityLoad[], asOf: string): LoadResult {
  const chronicDays = lastDays(asOf, CHRONIC_DAYS);
  const acuteDays = new Set(lastDays(asOf, ACUTE_DAYS));
  const inChronic = new Set(chronicDays);
  let acute = 0;
  let chronicSum = 0;
  let missingLoad = 0;
  for (const a of activities) {
    if (!inChronic.has(a.date)) continue;
    if (a.load === null || !Number.isFinite(a.load)) {
      missingLoad += 1;
      continue;
    }
    chronicSum += a.load;
    if (acuteDays.has(a.date)) acute += a.load;
  }
  const windowDates = activities.map((a) => a.date).filter((d) => inChronic.has(d));
  const earliest = windowDates.reduce<string | null>(
    // Stryker disable next-line EqualityOperator: equal date strings are interchangeable, so <= picks the same value
    (min, d) => (min === null || d < min ? d : min),
    null
  );
  const history = earliest === null ? 0 : daysBetween(earliest, asOf) + 1;
  const chronic = history === 0 ? 0 : chronicSum / (history / ACUTE_DAYS);
  const ratio = history >= MIN_HISTORY_DAYS && chronic > 0 ? acute / chronic : null;
  const evidence: Evidence[] = [
    { metric: 'acute_load', from: chronicDays[21], to: asOf, value: acute, unit: 'load', n: 7 },
    {
      metric: 'chronic_load',
      from: chronicDays[CHRONIC_DAYS - Math.max(history, 1)],
      to: asOf,
      value: chronic,
      unit: 'load/week',
      n: history,
    },
  ];
  return {
    acute,
    chronic,
    ratio,
    band: ratio === null ? null : loadBand(ratio),
    missingLoad,
    evidence,
  };
}
