import 'server-only';
import { getDb } from '@/db';
import { seriesRepo } from '@/db/repos/series';
import type { Point } from '@/db/repos/bucket';
import { grainFor } from './ranges';
import { windowFor } from './window';

const GRAMS_PER_KG = 1000;

export type WeightLoad =
  | { status: 'ok'; points: Point[]; coverage: { withReadings: number; days: number } }
  | { status: 'error'; errorName: string };

/**
 * Reads the morning weight series at the range grain, converted from grams to kg.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadWeightSeries(days: number, now: Date = new Date()): Promise<WeightLoad> {
  const { from, to } = windowFor(now, days);
  try {
    const repo = seriesRepo(await getDb());
    const grams = await repo.weight(from, to, grainFor(days));
    const points = grams.map((p) => ({
      date: p.date,
      value: p.value === null ? null : p.value / GRAMS_PER_KG,
    }));
    const withReadings = points.filter((p) => p.value !== null).length;
    return { status: 'ok', points, coverage: { withReadings, days } };
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('Weight read failed:', errorName);
    return { status: 'error', errorName };
  }
}
