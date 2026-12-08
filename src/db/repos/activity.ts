import { and, asc, gte, lte } from 'drizzle-orm';
import type { Db } from '../client';
import { activity, type ActivityRow } from '../schema';
import { assertNonNegative, definedOnly, parseDay } from './day';

/** Only the numeric columns: text and date columns are checked separately. */
function numericOnly(values: ActivityValues): Record<string, number | null | undefined> {
  return {
    durationS: values.durationS,
    distanceM: values.distanceM,
    avgHr: values.avgHr,
    maxHr: values.maxHr,
    teAerobic: values.teAerobic,
    teAnaerobic: values.teAnaerobic,
    trainingLoad: values.trainingLoad,
    avgRunCadence: values.avgRunCadence,
    hrZone1S: values.hrZone1S,
    hrZone2S: values.hrZone2S,
    hrZone3S: values.hrZone3S,
    hrZone4S: values.hrZone4S,
    hrZone5S: values.hrZone5S,
  };
}

/** Every column except `garminId` is optional: activity payloads vary by sport. */
export type ActivityValues = Omit<typeof activity.$inferInsert, 'id' | 'garminId'>;

export function activityRepo(db: Db) {
  return {
    /** Insert or overwrite by Garmin activity id, so a re-pull never duplicates an activity. */
    async upsert(garminId: string, values: ActivityValues): Promise<void> {
      if (typeof garminId !== 'string' || garminId.length === 0) {
        throw new RangeError('garminId is required');
      }
      if (values.date !== undefined && values.date !== null) parseDay(values.date);
      assertNonNegative(numericOnly(values));
      const set = definedOnly(values);
      if (Object.keys(set).length === 0) {
        await db.insert(activity).values({ garminId }).onConflictDoNothing();
        return;
      }
      await db
        .insert(activity)
        .values({ ...set, garminId })
        .onConflictDoUpdate({ target: activity.garminId, set });
    },

    /** Inclusive local-day range, oldest first. */
    range(from: string, to: string): Promise<ActivityRow[]> {
      return db
        .select()
        .from(activity)
        .where(
          and(gte(activity.date, parseDay(from, 'from')), lte(activity.date, parseDay(to, 'to')))
        )
        .orderBy(asc(activity.date), asc(activity.startTime));
    },
  };
}
