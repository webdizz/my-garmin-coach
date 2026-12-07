import 'server-only';
import { getDb } from '@/db';
import { seriesRepo } from '@/db/repos/series';
import type { Point } from '@/db/repos/bucket';
import { grainFor } from './ranges';
import { windowFor } from './window';

export type Vo2maxLoad =
  { status: 'ok'; bySport: Record<string, Point[]> } | { status: 'error'; errorName: string };

/**
 * Reads the VO2max series of every sport at the range grain.
 * A failed read returns status 'error' with the error name only; the message and rows are never logged.
 */
export async function loadVo2maxSeries(days: number, now: Date = new Date()): Promise<Vo2maxLoad> {
  const { from, to } = windowFor(now, days);
  try {
    const repo = seriesRepo(await getDb());
    return { status: 'ok', bySport: await repo.vo2maxBySport(from, to, grainFor(days)) };
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'unknown';
    console.error('VO2max read failed:', errorName);
    return { status: 'error', errorName };
  }
}
