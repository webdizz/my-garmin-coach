/** @jest-environment node */
import { eq } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { mondayOf } from '../repos/day';
import { PlanStateError, planRepo } from '../repos/plan';
import { activity, planSlot, planSuggestion, weatherForecast } from '../schema';
import type { Db } from '../client';
import { isPickOptionId } from '@/plan/pick-id';

// Synthetic data only. Dates are in 2030.
const TUE = '2030-03-05';
const WED = '2030-03-06';
const WEEK = '2030-03-04';

const FAMILY_BY_TYPE = (typeKey: string | null) => (typeKey === 'running' ? 'run' : null);

async function insertActivity(
  db: Db,
  garminId: string,
  values: { date: string; typeKey: string; startTime: string }
): Promise<string> {
  await activityRepo(db).upsert(garminId, { durationS: 1800, ...values });
  const [row] = await db
    .select({ id: activity.id })
    .from(activity)
    .where(eq(activity.garminId, garminId));
  return row.id;
}

const PICK = {
  date: TUE,
  sport: 'run',
  sessionType: 'run-long-easy',
  durationS: 2700,
  intensity: 'easy',
} as const;

describe('pickToday', () => {
  it('inserts the pick for the day and upserts its week', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const row = await repo.pickToday(PICK, isPickOptionId);
    expect(row).toMatchObject({
      date: TUE,
      weekStart: WEEK,
      sport: 'run',
      sessionType: 'run-long-easy',
      durationS: 2700,
      intensity: 'easy',
      status: 'planned',
    });
    expect((await repo.week(WEEK))?.weekStart).toBe(WEEK);
    expect(mondayOf(TUE)).toBe(WEEK);
  });

  it('replaces a planned pick and removes its forecast and suggestion', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const first = await repo.pickToday(PICK, isPickOptionId);
    await repo.recordForecast(
      first.id,
      { fetchedAt: new Date('2030-03-05T06:00:00Z'), tempC: 12 },
      { minC: 0, maxC: 30, noRain: true }
    );
    await repo.propose({
      slotId: first.id,
      proposedChange: { durationS: 60 },
      reason: 'test',
    });
    const second = await repo.pickToday({ ...PICK, sessionType: 'run-strides' }, isPickOptionId);
    const slots = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(slots.map((s) => s.id)).toEqual([second.id]);
    expect(await db.select().from(weatherForecast)).toEqual([]);
    expect(await db.select().from(planSuggestion)).toEqual([]);
  });

  it('refuses to replace a pick that was matched to an activity', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    await repo.setSlotStatus(slot.id, 'done');
    await expect(repo.pickToday(PICK, isPickOptionId)).rejects.toThrow(PlanStateError);
    await expect(repo.pickToday(PICK, isPickOptionId)).rejects.toThrow("today's pick is done");
  });

  it('keeps other days untouched', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday({ ...PICK, date: WED }, isPickOptionId);
    await repo.pickToday(PICK, isPickOptionId);
    const wed = await db.select().from(planSlot).where(eq(planSlot.date, WED));
    expect(wed).toHaveLength(1);
  });

  it('validates the input and names the field only', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await expect(repo.pickToday({ ...PICK, sport: '  ' }, isPickOptionId)).rejects.toThrow(
      'sport is required'
    );
    await expect(repo.pickToday({ ...PICK, intensity: 'max' }, isPickOptionId)).rejects.toThrow(
      'intensity'
    );
    await expect(repo.pickToday({ ...PICK, durationS: 1.5 }, isPickOptionId)).rejects.toThrow(
      'durationS'
    );
  });
});

describe('unpickToday', () => {
  it('deletes a planned pick with its children', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    await repo.recordForecast(
      slot.id,
      { fetchedAt: new Date('2030-03-05T06:00:00Z'), tempC: 12 },
      { minC: 0, maxC: 30, noRain: true }
    );
    await repo.unpickToday(TUE, isPickOptionId);
    expect(await db.select().from(planSlot)).toEqual([]);
    expect(await db.select().from(weatherForecast)).toEqual([]);
  });

  it('refuses to remove a matched pick', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    await repo.setSlotStatus(slot.id, 'done');
    await expect(repo.unpickToday(TUE, isPickOptionId)).rejects.toThrow(PlanStateError);
    expect(await db.select().from(planSlot)).toHaveLength(1);
  });

  it('does nothing when the day has no pick', async () => {
    const db = await createTestDb();
    await expect(planRepo(db).unpickToday(TUE, isPickOptionId)).resolves.toBeUndefined();
  });
});

describe('pickFor', () => {
  it('returns the pick for the day, or undefined', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    expect((await repo.pickFor(TUE, isPickOptionId))?.id).toBe(slot.id);
    expect(await repo.pickFor(WED, isPickOptionId)).toBeUndefined();
  });
});

describe('matchDone', () => {
  it('links a planned pick to the first same-family activity that day', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    const late = await insertActivity(db, 'late', {
      date: TUE,
      typeKey: 'running',
      startTime: '2030-03-05T18:00:00',
    });
    const early = await insertActivity(db, 'early', {
      date: TUE,
      typeKey: 'running',
      startTime: '2030-03-05T07:00:00',
    });
    expect(await repo.matchDone(TUE, FAMILY_BY_TYPE, isPickOptionId)).toBe(1);
    const row = (await db.select().from(planSlot).where(eq(planSlot.id, slot.id)))[0];
    expect(row).toMatchObject({ status: 'done', activityId: early });
    expect(row.activityId).not.toBe(late);
  });

  it('ignores activities of another family', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    await insertActivity(db, 'ride', {
      date: TUE,
      typeKey: 'cycling',
      startTime: '2030-03-05T07:00:00',
    });
    expect(await repo.matchDone(TUE, FAMILY_BY_TYPE, isPickOptionId)).toBe(0);
    const [row] = await db.select().from(planSlot);
    expect(row).toMatchObject({ status: 'planned', activityId: null });
  });

  it('leaves other days alone', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday({ ...PICK, date: WED }, isPickOptionId);
    await insertActivity(db, 'tue', {
      date: TUE,
      typeKey: 'running',
      startTime: '2030-03-05T07:00:00',
    });
    expect(await repo.matchDone(WED, FAMILY_BY_TYPE, isPickOptionId)).toBe(0);
    const [row] = await db.select().from(planSlot).where(eq(planSlot.date, WED));
    expect(row.status).toBe('planned');
  });

  it('returns 0 with no activity and never writes to activity', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    expect(await repo.matchDone(TUE, FAMILY_BY_TYPE, isPickOptionId)).toBe(0);
    expect(await db.select().from(activity)).toEqual([]);
  });

  it('does not touch a slot that is already done', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.pickToday(PICK, isPickOptionId);
    await repo.setSlotStatus(slot.id, 'skipped');
    await insertActivity(db, 'run', {
      date: TUE,
      typeKey: 'running',
      startTime: '2030-03-05T07:00:00',
    });
    expect(await repo.matchDone(TUE, FAMILY_BY_TYPE, isPickOptionId)).toBe(0);
  });
});

describe('legacy and skipped slots (GC-41)', () => {
  it('keeps a manual slot on the pick day when a pick replaces the planned pick', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const manual = await repo.addSlot({
      weekStart: WEEK,
      date: TUE,
      sport: 'run',
      sessionType: 'Easy shakeout',
      durationS: 1200,
    });
    await repo.pickToday(PICK, isPickOptionId);
    const [kept] = await db.select().from(planSlot).where(eq(planSlot.id, manual.id));
    expect(kept).toMatchObject({ status: 'planned', sessionType: 'Easy shakeout' });
  });

  it('pickFor ignores a skipped slot on the same date', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const pick = await repo.pickToday(PICK, isPickOptionId);
    await db.update(planSlot).set({ status: 'skipped' }).where(eq(planSlot.id, pick.id));
    expect(await repo.pickFor(TUE, isPickOptionId)).toBeUndefined();
  });

  it('matchDone does not claim an activity for a manual planned slot', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.addSlot({
      weekStart: WEEK,
      date: TUE,
      sport: 'run',
      sessionType: 'Easy shakeout',
      durationS: 1200,
    });
    await insertActivity(db, 'only', {
      date: TUE,
      typeKey: 'running',
      startTime: '2030-03-05T07:00:00',
    });
    expect(await repo.matchDone(TUE, FAMILY_BY_TYPE, isPickOptionId)).toBe(0);
  });
});
