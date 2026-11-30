import type { Db } from '../db/client';
import { planRepo } from '../db/repos/plan';
import { isPickOptionId } from './pick-id';
import { sportFamily } from './library/sport';

/** Counts from one `matchPicks` call. Counts only, never ids or payloads. */
export interface MatchResult {
  /** Planned picks linked to an activity and marked done. */
  matched: number;
}

/**
 * Links each open pick on `days` to a same-family activity that day (GC-41). A log only: it never
 * creates, edits or hides activities, and a pick with no matching activity stays `planned`.
 */
export async function matchPicks(db: Db, days: readonly string[]): Promise<MatchResult> {
  const repo = planRepo(db);
  let matched = 0;
  for (const day of days) {
    matched += await repo.matchDone(day, sportFamily, isPickOptionId);
  }
  return { matched };
}
