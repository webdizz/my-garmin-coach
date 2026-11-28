/** @jest-environment node */
import { eq } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { PlanInputError, PlanStateError, planRepo } from '../repos/plan';
import { DEFAULT_WEATHER_LIMITS, type WeatherLimits } from '../repos/plan-rules';
import { activity, goal, planSuggestion, trainingSlot } from '../schema';
import type { Db } from '../client';

// Synthetic data only. Dates are in 2030.
const WEEK = '2030-03-04';
const TUE = '2030-03-05';
const WED = '2030-03-06';
const NOW = new Date('2030-03-05T12:00:00Z');
const ZERO_ID = '0'.repeat(26);

async function setup() {
  const db = await createTestDb();
  const repo = planRepo(db);
  await repo.upsertWeek(WEEK);
  const slot = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'running' });
  return { db, repo, slot };
}

/** Inserts a synthetic goal and returns its id. */
async function insertGoal(db: Db): Promise<string> {
  const [row] = await db
    .insert(goal)
    .values({ event: 'Synthetic race', date: '2030-10-01' })
    .returning();
  return row.id;
}

/** Inserts a synthetic weekly training slot and returns its id. */
async function insertTrainingSlot(db: Db): Promise<string> {
  const [row] = await db
    .insert(trainingSlot)
    .values({ weekday: 2, start: '06:00', end: '07:00', kind: 'run' })
    .returning();
  return row.id;
}

describe('upsertWeek input', () => {
  it('stores goalId and summary, and rejects over-long or non-text values', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const goalId = await insertGoal(db);
    const week = await repo.upsertWeek(WEEK, { goalId, summary: 'Build' });
    expect(week).toMatchObject({ goalId, summary: 'Build' });
    await expect(repo.upsertWeek(WEEK, { goalId: 'x'.repeat(27) })).rejects.toThrow('at most 26');
    await expect(repo.upsertWeek(WEEK, { goalId: ZERO_ID })).rejects.toThrow(
      'does not match a goal'
    );
    await expect(repo.upsertWeek(WEEK, { summary: 42 })).rejects.toThrow('is required');
    await expect(repo.upsertWeek(WEEK, { summary: 'x'.repeat(501) })).rejects.toThrow(
      'at most 500'
    );
  });

  it('clears goalId and summary when they are passed as null', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.upsertWeek(WEEK, { goalId: await insertGoal(db), summary: 'Build' });
    expect(await repo.upsertWeek(WEEK, { goalId: null, summary: null })).toMatchObject({
      goalId: null,
      summary: null,
    });
  });
});

describe('addSlot and setSlotStatus input', () => {
  it('stores the optional fields when they are given', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slotRef = await insertTrainingSlot(db);
    const slot = await repo.addSlot({
      weekStart: WEEK,
      date: TUE,
      sport: 'cycling',
      slotRef,
      sessionType: 'intervals',
      durationS: 3600,
      intensity: 'hard',
    });
    expect(slot).toMatchObject({
      slotRef,
      sessionType: 'intervals',
      durationS: 3600,
      intensity: 'hard',
    });
  });

  it('rejects a slotRef that is not a training slot', async () => {
    const repo = planRepo(await createTestDb());
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'cycling', slotRef: ZERO_ID })
    ).rejects.toThrow('does not match a training slot');
  });

  it('rejects an empty sport, an unknown intensity and an over-long session type', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.addSlot({ weekStart: WEEK, date: TUE, sport: '  ' })).rejects.toThrow(
      'sport is required'
    );
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', intensity: 'max' })
    ).rejects.toThrow(PlanInputError);
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'run', sessionType: 'x'.repeat(121) })
    ).rejects.toThrow('at most 120');
  });

  it('moves a slot to done only for a known slot and a valid id', async () => {
    const { repo, slot } = await setup();
    await expect(repo.linkActivity(slot.id, '')).rejects.toThrow('activityId is required');
    await expect(repo.linkActivity(ZERO_ID, ZERO_ID)).rejects.toThrow('slot id not found');
    expect(await repo.setSlotStatus(slot.id, 'skipped')).toMatchObject({ status: 'skipped' });
    await expect(repo.setSlotStatus(ZERO_ID, 'done')).rejects.toThrow(PlanStateError);
  });
});

describe('propose input', () => {
  it('rejects a patch that is not an object, metrics that are not a list, and bad metric items', async () => {
    const { repo, slot } = await setup();
    const base = { slotId: slot.id, reason: 'Tired' };
    await expect(repo.propose({ ...base, proposedChange: 'move' })).rejects.toThrow(
      'must be an object'
    );
    await expect(repo.propose({ ...base, proposedChange: ['date'] })).rejects.toThrow(
      'must be an object'
    );
    await expect(
      repo.propose({ ...base, proposedChange: { sport: 'bike' }, metricsUsed: 'hrv' })
    ).rejects.toThrow('must be a list');
    await expect(
      repo.propose({ ...base, proposedChange: { sport: 'bike' }, metricsUsed: [null] })
    ).rejects.toThrow('must be objects');
    await expect(
      repo.propose({
        ...base,
        proposedChange: { sport: 'bike' },
        metricsUsed: [{ metric: 'hrv', value: 40, unit: 'ms', from: '2030-02-30', to: TUE }],
      })
    ).rejects.toThrow('metricsUsed.from');
  });

  it('rejects a reason that is blank, and a whole-seconds field that is fractional', async () => {
    const { repo, slot } = await setup();
    await expect(
      repo.propose({ slotId: slot.id, proposedChange: { sport: 'bike' }, reason: '' })
    ).rejects.toThrow('reason is required');
    await expect(
      repo.propose({ slotId: slot.id, proposedChange: { durationS: 60.5 }, reason: 'x' })
    ).rejects.toThrow('whole number of seconds');
  });
});

describe('recordForecast input', () => {
  it('rounds precipProbPct, accepts nulls, and rejects out-of-range probability', async () => {
    const { repo, slot } = await setup();
    const row = await repo.recordForecast(
      slot.id,
      { fetchedAt: NOW, tempC: null, precipMm: null, precipProbPct: 40.6 },
      DEFAULT_WEATHER_LIMITS
    );
    expect(row).toMatchObject({ precipProbPct: 41, tempC: null, ok: null });
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: NOW, precipProbPct: 101 }, DEFAULT_WEATHER_LIMITS)
    ).rejects.toThrow('at most 100');
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: NOW, tempC: Number.NaN }, DEFAULT_WEATHER_LIMITS)
    ).rejects.toThrow('finite number');
  });

  it('rejects a noRain that is not a boolean, so a stored string cannot switch the check on', async () => {
    const { repo, slot } = await setup();
    const malformed = { noRain: 'false', minC: 3, maxC: 28 } as unknown as WeatherLimits;
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: NOW, tempC: 20, precipMm: 1 }, malformed)
    ).rejects.toThrow('noRain must be true or false');
    expect(await repo.forecastFor(slot.id)).toBeUndefined();
  });

  it('rejects an unknown slot and a non-finite limit', async () => {
    const { repo, slot } = await setup();
    await expect(
      repo.recordForecast(ZERO_ID, { fetchedAt: NOW, tempC: 10 }, DEFAULT_WEATHER_LIMITS)
    ).rejects.toThrow('slot id not found');
    await expect(
      repo.recordForecast(
        slot.id,
        { fetchedAt: NOW, tempC: 10 },
        { noRain: true, minC: Number.NaN, maxC: 20 }
      )
    ).rejects.toThrow('finite numbers');
  });
});

describe('undo restores only the columns the patch changed', () => {
  it('leaves a patched column alone when an older snapshot does not carry it', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'bike', durationS: 1200 },
      reason: 'Swap',
    });
    await repo.apply(s.id);
    // Simulate a snapshot written before `durationS` was stored: drop that key.
    const older: Partial<typeof slot> = { ...slot };
    delete older.durationS;
    await db
      .update(planSuggestion)
      .set({ previousSnapshot: older as typeof slot })
      .where(eq(planSuggestion.id, s.id));

    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ sport: 'running', durationS: 1200 });
  });

  it('does not overwrite an activity link or done status set after apply', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'bike', date: WED },
      reason: 'Swap',
    });
    await repo.apply(s.id);
    await db.insert(activity).values({ garminId: 'synthetic-undo', date: WED, trainingLoad: 50 });
    const [act] = await db
      .select({ id: activity.id })
      .from(activity)
      .where(eq(activity.garminId, 'synthetic-undo'));
    await repo.linkActivity(slot.id, act.id);

    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({
      sport: 'running',
      date: TUE,
      status: 'done',
      activityId: act.id,
    });
  });

  it('does not overwrite a status the user set after apply', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { date: WED },
      reason: 'Swap',
    });
    await repo.apply(s.id);
    await repo.setSlotStatus(slot.id, 'skipped');

    await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ date: TUE, status: 'skipped' });
  });

  it('refuses to undo an applied suggestion whose snapshot is missing', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'bike' },
      reason: 'Swap',
    });
    await repo.apply(s.id);
    await db
      .update(planSuggestion)
      .set({ previousSnapshot: null })
      .where(eq(planSuggestion.id, s.id));
    await expect(repo.undo(s.id)).rejects.toThrow('no decision or snapshot');
  });

  it('orders two applies in the same millisecond so undo still sees the later one', async () => {
    const { repo, slot } = await setup();
    const first = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'bike' },
      reason: 'a',
    });
    const second = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 900 },
      reason: 'b',
    });
    const a = await repo.apply(first.id);
    const b = await repo.apply(second.id);
    expect(b.decidedAt?.getTime() ?? 0).toBeGreaterThan(a.decidedAt?.getTime() ?? 0);
    await expect(repo.undo(first.id)).rejects.toThrow('undo it first');
  });
});
