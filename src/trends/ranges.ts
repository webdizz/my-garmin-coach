import type { Grain } from '@/db/repos/bucket';

export function grainFor(days: number): Grain {
  return days <= 30 ? 'day' : 'week';
}

export const TRENDS_RANGES = [
  { label: '7D', days: 7, grain: grainFor(7) },
  { label: '30D', days: 30, grain: grainFor(30) },
  { label: '90D', days: 90, grain: grainFor(90) },
  { label: '1Y', days: 365, grain: grainFor(365) },
] as const;
