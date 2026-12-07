import type { Grain } from '@/db/repos/bucket';

export function grainFor(days: number): Grain {
  return days <= 30 ? 'day' : 'week';
}

export const TRENDS_RANGES = [
  { key: '7D', label: '7D', days: 7, grain: grainFor(7) },
  { key: '30D', label: '30D', days: 30, grain: grainFor(30) },
  { key: '90D', label: '90D', days: 90, grain: grainFor(90) },
  { key: '180D', label: '6M', days: 180, grain: grainFor(180) },
] as const;

/** Range from the URL (?range=7D), matched case-insensitively. Unknown or missing values fall back to 30D. */
export function pickRange(raw: string | undefined) {
  return TRENDS_RANGES.find((r) => r.key === raw?.toUpperCase()) ?? TRENDS_RANGES[1];
}
