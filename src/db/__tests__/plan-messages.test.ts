/** @jest-environment node */
import { eq, sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { PlanNotFoundError, PlanStateError, planRepo } from '../repos/plan';
import {
  activity,
  goal,
  INTENSITIES,
  PLAN_WEEK_STATUSES,
  planSlot,
  planSuggestion,
} from '../schema';
import type { Db } from '../client';
import { isPickOptionId } from '@/plan/pick-id';

// Synthetic data only. Dates are in 2030.
const WEEK = '2030-03-04';
const TUE = '2030-03-05';
const SUN = '2030-03-10';
const NEXT_MON = '2030-03-11';
const PREV_SUN = '2030-03-03';
const PICK = {
  date: TUE,
  sport: 'run',
  sessionType: 'run-long-easy',
  durationS: 2700,
  intensity: 'easy',
} as const;

async function setup() {
  const db = await createTestDb();
  const repo = planRepo(db);
  await repo.upsertWeek(WEEK);
  const slot = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'running' });
  return { db, repo, slot };
}

afterEach(() => {
  jest.restoreAllMocks();
});

/**
 * Simulates a competing writer: the first `update` inside a transaction first flips the suggestion
 * to `kept`, so the guarded update sees a state that is no longer `pending`.
 */
function raceBeforeWrite(db: Db, suggestionId: string): Db {
  return new Proxy(db, {
    get(target, prop) {
      if (prop !== 'transaction') return Reflect.get(target, prop, target) as unknown;
      return (cb: (tx: Db) => Promise<unknown>) =>
        target.transaction((tx) => {
          let raced = false;
          const racing = new Proxy(tx, {
            get(t, p) {
              if (p !== 'update' || raced) return Reflect.get(t, p, t) as unknown;
              raced = true;
              return (table: unknown) => ({
                set: (values: object) => ({
                  where: (cond: unknown) => ({
                    returning: () => ({
                      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
                        t
                          .run(
                            sql`UPDATE plan_suggestion SET state = 'kept' WHERE id = ${suggestionId}`
                          )
                          .then(() =>
                            t
                              .update(table as never)
                              .set(values)
                              .where(cond as never)
                              .returning()
                          )
                          .then(resolve, reject),
                    }),
                  }),
                }),
              });
            },
          });
          return cb(racing as unknown as Db);
        });
    },
  });
}

describe('plan text and enum fields', () => {
  it('trims a text field before storing it', async () => {
    const { repo } = await setup();
    const row = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: '  Ride  ' });
    expect(row.sport).toBe('Ride');
  });

  it('names the allowed values when a week status is unknown', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.upsertWeek(WEEK, { status: 'bogus' })).rejects.toThrow(
      `status must be one of ${PLAN_WEEK_STATUSES.join(', ')}`
    );
  });

  it('names the allowed intensities when a slot intensity is unknown', async () => {
    const { repo } = await setup();
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', intensity: 'max' })
    ).rejects.toThrow(`intensity must be one of ${INTENSITIES.join(', ')}`);
  });

  it('names each optional text field when it is blank', async () => {
    const { repo } = await setup();
    await expect(repo.upsertWeek(WEEK, { goalId: '  ' })).rejects.toThrow('goalId is required');
    await expect(repo.upsertWeek(WEEK, { summary: '  ' })).rejects.toThrow('summary is required');
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', slotRef: '  ' })
    ).rejects.toThrow('slotRef is required');
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: '  ' })
    ).rejects.toThrow('sessionType is required');
  });

  it('accepts a whole duration of zero and rejects a negative one with a named error', async () => {
    const { repo } = await setup();
    const row = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', durationS: 0 });
    expect(row.durationS).toBe(0);
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', durationS: -1 })
    ).rejects.toThrow('durationS must be a whole number of seconds');
  });

  it('treats an unset weekly goal as a field left alone, not as a clear', async () => {
    const { db, repo } = await setup();
    const [g] = await db
      .insert(goal)
      .values({ event: 'Synthetic race', date: '2030-10-01' })
      .returning();
    await repo.upsertWeek(WEEK, { goalId: g.id });
    await repo.upsertWeek(WEEK, { status: 'closed' });
    expect(await repo.week(WEEK)).toMatchObject({ goalId: g.id, status: 'closed' });
  });
});

describe('addSlot date window and pickToday/unpickToday messages', () => {
  it('accepts the first and last day of the week, and rejects the days either side', async () => {
    const { repo } = await setup();
    await expect(
      repo.addSlot({ weekStart: WEEK, date: WEEK, sport: 'run' })
    ).resolves.toMatchObject({ date: WEEK });
    await expect(repo.addSlot({ weekStart: WEEK, date: SUN, sport: 'run' })).resolves.toMatchObject(
      {
        date: SUN,
      }
    );
    await expect(repo.addSlot({ weekStart: WEEK, date: PREV_SUN, sport: 'run' })).rejects.toThrow(
      'date must fall inside the week of weekStart'
    );
    await expect(repo.addSlot({ weekStart: WEEK, date: NEXT_MON, sport: 'run' })).rejects.toThrow(
      'date must fall inside the week of weekStart'
    );
  });

  it('names the date field when pickToday gets an invalid day', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.pickToday({ ...PICK, date: 'bad' }, isPickOptionId)).rejects.toThrow(
      'date must be YYYY-MM-DD'
    );
  });

  it('names the date field when unpickToday or pickFor gets an invalid day', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.unpickToday('bad', isPickOptionId)).rejects.toThrow(
      'date must be YYYY-MM-DD'
    );
    await expect(repo.pickFor('bad', isPickOptionId)).rejects.toThrow('date must be YYYY-MM-DD');
  });

  it('names the date field when matchDone gets an invalid day', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.matchDone('bad', () => null, isPickOptionId)).rejects.toThrow(
      'date must be YYYY-MM-DD'
    );
  });

  it('refuses to unpick a pick that is done', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    await db.update(planSlot).set({ status: 'done' }).where(eq(planSlot.date, TUE));
    await expect(repo.unpickToday(TUE, isPickOptionId)).rejects.toThrow(
      "today's pick is done; it cannot be removed"
    );
  });

  it('removes only the planned pick and keeps a done pick when both exist on the day', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    await db.insert(planSlot).values({
      weekStart: WEEK,
      date: TUE,
      sport: 'run',
      sessionType: 'run-long-easy',
      status: 'done',
    });
    await repo.unpickToday(TUE, isPickOptionId);
    const remaining = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(remaining).toEqual([expect.objectContaining({ status: 'done', sport: 'run' })]);
  });

  it('keeps a planned manual slot when unpicking, and a done manual slot does not block it', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: 'Strides' });
    await repo.pickToday(PICK, isPickOptionId);
    await db.update(planSlot).set({ status: 'done' }).where(eq(planSlot.sessionType, 'Strides'));
    await repo.unpickToday(TUE, isPickOptionId);
    const remaining = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(remaining.map((r) => r.sessionType)).toEqual(['Strides']);
  });

  it('leaves a manual planned slot alone when there is no pick to remove', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: 'Strides' });
    await repo.unpickToday(TUE, isPickOptionId);
    const remaining = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(remaining.map((r) => r.sessionType)).toEqual(['Strides']);
  });

  it('does not treat a done manual slot as a done pick when there is no pick', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: 'Strides' });
    await db.update(planSlot).set({ status: 'done' }).where(eq(planSlot.sessionType, 'Strides'));
    await expect(repo.unpickToday(TUE, isPickOptionId)).resolves.toBeUndefined();
  });

  it('keeps a skipped pick when a new pick replaces the planned one', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    await db.update(planSlot).set({ status: 'skipped' }).where(eq(planSlot.date, TUE));
    await repo.pickToday({ ...PICK, sessionType: 'rest', sport: 'rest' }, isPickOptionId);
    const remaining = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(remaining.map((r) => `${r.sessionType}:${r.status}`).sort()).toEqual([
      'rest:planned',
      'run-long-easy:skipped',
    ]);
  });

  it('names sessionType when a pick has a blank session type', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.pickToday({ ...PICK, sessionType: '  ' }, isPickOptionId)).rejects.toThrow(
      'sessionType is required'
    );
  });

  it('pickFor ignores a skipped pick', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday(PICK, isPickOptionId);
    await db.update(planSlot).set({ status: 'skipped' }).where(eq(planSlot.date, TUE));
    expect(await repo.pickFor(TUE, isPickOptionId)).toBeUndefined();
  });

  it('pickToday keeps a planned manual slot, and replaces a planned pick, on the same day', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: 'Strides' });
    await repo.pickToday(PICK, isPickOptionId);
    await repo.pickToday({ ...PICK, sessionType: 'rest', sport: 'rest' }, isPickOptionId);
    const remaining = await db.select().from(planSlot).where(eq(planSlot.date, TUE));
    expect(remaining.map((r) => r.sessionType).sort()).toEqual(['Strides', 'rest']);
  });
});

describe('suggestion proposal parsing', () => {
  it('rejects a proposed change that is not an object', async () => {
    const { repo, slot } = await setup();
    for (const bad of ['text', null, [{ date: TUE }]]) {
      await expect(
        repo.propose({ slotId: slot.id, proposedChange: bad, reason: 'x' })
      ).rejects.toThrow('proposedChange must be an object');
    }
  });

  it('names each field when it is invalid inside a proposed change', async () => {
    const { repo, slot } = await setup();
    const propose = (proposedChange: unknown) =>
      repo.propose({ slotId: slot.id, proposedChange, reason: 'x' });
    await expect(propose({ date: 'bad' })).rejects.toThrow('date must be YYYY-MM-DD');
    await expect(propose({ sport: '  ' })).rejects.toThrow('sport is required');
    await expect(propose({ sessionType: '  ' })).rejects.toThrow('sessionType is required');
    await expect(propose({ durationS: -4 })).rejects.toThrow(
      'durationS must be a whole number of seconds'
    );
    await expect(propose({ intensity: 'max' })).rejects.toThrow('intensity must be one of');
  });

  it('accepts a proposed session type on its own', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sessionType: 'Tempo' },
      reason: 'Swap',
    });
    expect(s.proposedChange).toEqual({ sessionType: 'Tempo' });
  });

  it('names each metric field when it is invalid', async () => {
    const { repo, slot } = await setup();
    const metric = (m: Record<string, unknown>) =>
      repo.propose({
        slotId: slot.id,
        proposedChange: { sport: 'run' },
        reason: 'x',
        metricsUsed: [m],
      });
    const good = { metric: 'hrv', value: 40, unit: 'ms', from: TUE, to: TUE };
    await expect(metric({ ...good, metric: '  ' })).rejects.toThrow(
      'metricsUsed.metric is required'
    );
    await expect(metric({ ...good, unit: '  ' })).rejects.toThrow('metricsUsed.unit is required');
    await expect(metric({ ...good, to: 'bad' })).rejects.toThrow(
      'metricsUsed.to must be YYYY-MM-DD'
    );
    await expect(metric({ ...good, from: 'bad' })).rejects.toThrow(
      'metricsUsed.from must be YYYY-MM-DD'
    );
  });

  it('rejects a metrics item that is not an object', async () => {
    const { repo, slot } = await setup();
    for (const item of [null, 'hrv']) {
      await expect(
        repo.propose({
          slotId: slot.id,
          proposedChange: { sport: 'run' },
          reason: 'x',
          metricsUsed: [item],
        })
      ).rejects.toThrow('metricsUsed items must be objects');
    }
  });
});

describe('apply and undo state rules', () => {
  it('names the state the action needs when a suggestion is applied twice', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    await repo.apply(s.id);
    await expect(repo.apply(s.id)).rejects.toThrow(
      new PlanStateError('suggestion state is applied; this action needs pending')
    );
  });

  it('names the states undo accepts when the suggestion is still pending', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    await expect(repo.undo(s.id)).rejects.toThrow(
      'suggestion state is pending; this action needs applied or kept'
    );
  });

  it('keeps the status planned when an applied suggestion names the current date', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: { date: TUE }, reason: 'x' });
    await repo.apply(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ date: TUE, status: 'planned' });
  });

  it('keeps a status the user set after apply when the proposed date is the current date', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: { date: TUE }, reason: 'x' });
    await repo.apply(s.id);
    await repo.setSlotStatus(slot.id, 'moved');
    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ date: TUE, status: 'moved' });
  });

  it('keeps a status the user set after apply when the apply did not move the date', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'trail' },
      reason: 'x',
    });
    await repo.apply(s.id);
    await repo.setSlotStatus(slot.id, 'moved');
    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ sport: 'running', status: 'moved' });
  });

  it('keeps a column the patch did not touch, even if it changed after apply', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'trail' },
      reason: 'x',
    });
    await repo.apply(s.id);
    await db.update(planSlot).set({ durationS: 999 }).where(eq(planSlot.id, slot.id));
    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ sport: 'running', durationS: 999 });
  });

  it('applies a non-date change without moving the slot status', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'trail' },
      reason: 'x',
    });
    await repo.apply(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ sport: 'trail', status: 'planned' });
  });

  it('reports a suggestion whose state changed before the write, and rolls the whole call back', async () => {
    const { db, repo, slot } = await setup();
    const before = await repo.slot(slot.id);
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    await expect(planRepo(raceBeforeWrite(db, s.id)).keep(s.id)).rejects.toThrow(
      new PlanStateError('suggestion state changed; reload and retry')
    );
    expect(await repo.slot(slot.id)).toEqual(before);
    const [row] = await db.select().from(planSuggestion).where(eq(planSuggestion.id, s.id));
    expect(row.state).toBe('pending');
  });
});

describe('decision times for undo ordering', () => {
  it('gives a same-millisecond apply a time strictly after the previous one', async () => {
    const { repo, slot } = await setup();
    const a = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    const b = await repo.propose({
      slotId: slot.id,
      proposedChange: { intensity: 'moderate' },
      reason: 'y',
    });
    jest.spyOn(Date, 'now').mockReturnValue(5000);
    const first = await repo.apply(a.id);
    const second = await repo.apply(b.id);
    expect(first.decidedAt?.getTime()).toBe(5000);
    expect(second.decidedAt?.getTime()).toBe(5001);
  });

  it('places a new apply after the latest earlier decision, even when that one is not the last row', async () => {
    const { db, repo, slot } = await setup();
    const early = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    const late = await repo.propose({
      slotId: slot.id,
      proposedChange: { intensity: 'moderate' },
      reason: 'y',
    });
    const next = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'trail' },
      reason: 'z',
    });
    const spy = jest.spyOn(Date, 'now');
    spy.mockReturnValue(9000);
    await repo.apply(late.id);
    spy.mockReturnValue(1000);
    await repo.apply(early.id);
    spy.mockReturnValue(0);
    const after = await repo.apply(next.id);
    expect(after.decidedAt?.getTime()).toBe(9002);
    expect(await db.select().from(planSuggestion)).toHaveLength(3);
  });

  it('uses the current time when it is later than every earlier decision', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'x',
    });
    jest.spyOn(Date, 'now').mockReturnValue(7000);
    expect((await repo.apply(s.id)).decidedAt?.getTime()).toBe(7000);
  });
});

describe('forecast and weekly load input checks', () => {
  it('names the precipitation probability field when it is negative', async () => {
    const { repo, slot } = await setup();
    await expect(
      repo.recordForecast(
        slot.id,
        { fetchedAt: new Date(), precipProbPct: -1 },
        { minC: 0, maxC: 30, noRain: true }
      )
    ).rejects.toThrow('precipProbPct must be a non-negative number');
  });

  it('names each forecast field when its value is not a valid number', async () => {
    const { repo, slot } = await setup();
    const limits = { minC: 0, maxC: 30, noRain: true };
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: new Date(), tempC: 'warm' as never }, limits)
    ).rejects.toThrow('tempC must be a finite number');
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: new Date(), precipMm: -1 }, limits)
    ).rejects.toThrow('precipMm must be a non-negative number');
  });

  it('accepts a precipitation probability of exactly 100 and rejects 101', async () => {
    const { repo, slot } = await setup();
    const row = await repo.recordForecast(
      slot.id,
      { fetchedAt: new Date(), precipProbPct: 100 },
      { minC: 0, maxC: 30, noRain: true }
    );
    expect(row.precipProbPct).toBe(100);
    await expect(
      repo.recordForecast(
        slot.id,
        { fetchedAt: new Date(), precipProbPct: 101 },
        { minC: 0, maxC: 30, noRain: true }
      )
    ).rejects.toThrow('precipProbPct must be at most 100');
  });

  it('accepts a limit where minC equals maxC, and rejects minC above maxC', async () => {
    const { repo, slot } = await setup();
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: new Date() }, { minC: 15, maxC: 15, noRain: false })
    ).resolves.toMatchObject({ slotId: slot.id });
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: new Date() }, { minC: 16, maxC: 15, noRain: false })
    ).rejects.toThrow('minC must not exceed maxC');
  });

  it('names the from and to fields of a weekly load range', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.weeklyLoad('bad', '2030-03-10')).rejects.toThrow('from must be YYYY-MM-DD');
    await expect(repo.weeklyLoad('2030-03-01', 'bad')).rejects.toThrow('to must be YYYY-MM-DD');
  });

  it('returns nothing for an empty slot list', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.forecastsForSlots([])).resolves.toEqual([]);
  });
});

describe('plan misc', () => {
  it('names the slot when a status change targets an unknown slot', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.setSlotStatus('01NOSUCHSLOT0000000000000', 'done')).rejects.toThrow(
      new PlanNotFoundError('slot id not found')
    );
  });

  it('names the slot when undo finds an applied suggestion whose slot has gone', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'trail' },
      reason: 'x',
    });
    await repo.apply(s.id);
    await db.run(sql`PRAGMA foreign_keys = OFF`);
    await db.run(sql`DELETE FROM plan_slot WHERE id = ${slot.id}`);
    await db.run(sql`PRAGMA foreign_keys = ON`);
    await expect(repo.undo(s.id)).rejects.toThrow(new PlanNotFoundError('slot id not found'));
  });

  it('names the slot when a forecast targets an unknown slot', async () => {
    const repo = planRepo(await createTestDb());
    await expect(
      repo.recordForecast(
        '01NOSUCHSLOT0000000000000',
        { fetchedAt: new Date() },
        { minC: 0, maxC: 30, noRain: false }
      )
    ).rejects.toThrow(new PlanNotFoundError('slot id not found'));
  });

  it('rejects a slot status that is not one of the known statuses', async () => {
    const { repo, slot } = await setup();
    await expect(repo.setSlotStatus(slot.id, 'bogus')).rejects.toThrow('status must be one of');
  });

  it('names the proposal slot field when it is blank', async () => {
    const repo = planRepo(await createTestDb());
    await expect(
      repo.propose({ slotId: '  ', proposedChange: { sport: 'run' }, reason: 'x' })
    ).rejects.toThrow('slotId is required');
  });

  it('rejects an activity id longer than 26 characters', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.upsertWeek(WEEK);
    const slot = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run' });
    await expect(repo.linkActivity(slot.id, 'x'.repeat(27))).rejects.toThrow('at most 26');
    expect(await db.select().from(activity)).toEqual([]);
  });

  it('returns the stored forecast for a slot id', async () => {
    const { db, repo, slot } = await setup();
    await repo.recordForecast(
      slot.id,
      { fetchedAt: new Date() },
      { minC: 0, maxC: 30, noRain: false }
    );
    const rows = await repo.forecastsForSlots([slot.id]);
    expect(rows).toEqual([expect.objectContaining({ slotId: slot.id })]);
    expect(await db.all(sql`SELECT COUNT(*) AS n FROM weather_forecast`)).toEqual([{ n: 1 }]);
  });
});
