/** @jest-environment node */
import { eq } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { DayInputError, mondayOf, addDays } from '../repos/day';
import { settingsRepo } from '../repos/settings';
import { PlanInputError, PlanStateError, planRepo } from '../repos/plan';
import { DEFAULT_WEATHER_LIMITS } from '../repos/plan-rules';
import { activity, planSlot, planSuggestion } from '../schema';
import type { Db } from '../client';

// Synthetic data only. Dates are in 2030.
const WEEK = '2030-03-04'; // Monday
const TUE = '2030-03-05';
const WED = '2030-03-06';
const UNKNOWN_ID = '01UNKNOWN0000000000000000X';
const NO_ACTIVITY_ID = '0'.repeat(26);

const METRIC = [
  { metric: 'resting_hr', value: 52, unit: 'bpm', from: '2030-03-01', to: '2030-03-04' },
];
const CHANGE = { date: WED, durationS: 3600, intensity: 'moderate' };

/** Inserts a synthetic activity row and returns its id. */
async function insertActivity(db: Db): Promise<string> {
  await activityRepo(db).upsert('synthetic-1', { date: TUE, trainingLoad: 80 });
  const [row] = await db
    .select({ id: activity.id })
    .from(activity)
    .where(eq(activity.garminId, 'synthetic-1'));
  return row.id;
}

async function setup() {
  const db = await createTestDb();
  const repo = planRepo(db);
  await repo.upsertWeek(WEEK, { status: 'active' });
  const slot = await repo.addSlot({
    weekStart: WEEK,
    date: TUE,
    sport: 'running',
    sessionType: 'easy run',
    durationS: 2700,
    intensity: 'easy',
  });
  return { db, repo, slot };
}

describe('plan weeks', () => {
  it('rejects a week key that is not a Monday', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.upsertWeek('2030-03-05')).rejects.toThrow(DayInputError);
    await expect(repo.upsertWeek('2030-03-05')).rejects.toThrow('must be a Monday');
    await expect(repo.week('2030-03-10')).rejects.toThrow('must be a Monday');
    await expect(repo.slotsForWeek('2030-03-05')).rejects.toThrow('must be a Monday');
  });

  it('upserts a week and changes only the fields given', async () => {
    const repo = planRepo(await createTestDb());
    await repo.upsertWeek(WEEK, { status: 'active', summary: 'Base build' });
    await repo.upsertWeek(WEEK, { status: 'closed' });
    expect(await repo.week(WEEK)).toMatchObject({ status: 'closed', summary: 'Base build' });
  });

  it('rejects an unknown status', async () => {
    const repo = planRepo(await createTestDb());
    await expect(repo.upsertWeek(WEEK, { status: 'paused' })).rejects.toThrow(PlanInputError);
  });
});

describe('plan slots', () => {
  it('rejects a date outside the week it is added to', async () => {
    const { repo } = await setup();
    await expect(
      repo.addSlot({ weekStart: WEEK, date: '2030-03-11', sport: 'running' })
    ).rejects.toThrow('inside the week');
  });

  it('defaults status to planned and rejects a bad duration', async () => {
    const { repo, slot } = await setup();
    expect(slot).toMatchObject({ status: 'planned', activityId: null });
    await expect(
      repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'running', durationS: 1.5 })
    ).rejects.toThrow('whole number of seconds');
  });

  it('links an activity and marks the slot done', async () => {
    const { db, repo, slot } = await setup();
    const activityId = await insertActivity(db);
    const linked = await repo.linkActivity(slot.id, activityId);
    expect(linked).toMatchObject({ status: 'done', activityId });
  });

  it('refuses to link an activity id that does not exist', async () => {
    const { repo, slot } = await setup();
    await expect(repo.linkActivity(slot.id, NO_ACTIVITY_ID)).rejects.toThrow(
      'does not match an activity'
    );
    expect(await repo.slot(slot.id)).toMatchObject({ status: 'planned', activityId: null });
  });

  it('rejects an unknown slot id and an unknown status', async () => {
    const { repo, slot } = await setup();
    await expect(repo.setSlotStatus(UNKNOWN_ID, 'done')).rejects.toThrow(PlanStateError);
    await expect(repo.setSlotStatus(slot.id, 'finished')).rejects.toThrow(PlanInputError);
  });
});

describe('plan suggestions', () => {
  it('propose stores a pending suggestion and leaves the slot unchanged', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: CHANGE,
      reason: 'Rain on Tuesday',
      metricsUsed: METRIC,
    });
    expect(s).toMatchObject({ state: 'pending', decidedAt: null, previousSnapshot: null });
    expect(await repo.slot(slot.id)).toEqual(slot);
    expect(await repo.pending(WEEK)).toHaveLength(1);
  });

  it('rejects an empty patch, an unknown field and a bad metric', async () => {
    const { repo, slot } = await setup();
    const base = { slotId: slot.id, reason: 'Tired' };
    await expect(repo.propose({ ...base, proposedChange: {} })).rejects.toThrow(
      'at least one field'
    );
    await expect(repo.propose({ ...base, proposedChange: { colour: 'red' } })).rejects.toThrow(
      'not a plan field'
    );
    await expect(repo.propose({ ...base, proposedChange: { intensity: 'max' } })).rejects.toThrow(
      'intensity must be one of'
    );
    await expect(
      repo.propose({
        ...base,
        proposedChange: { sport: 'cycling' },
        metricsUsed: [{ metric: 'x', value: Number.NaN, unit: 'u', from: TUE, to: TUE }],
      })
    ).rejects.toThrow('finite number');
  });

  it('rejects a proposal for an unknown slot', async () => {
    const { repo } = await setup();
    await expect(
      repo.propose({ slotId: UNKNOWN_ID, proposedChange: CHANGE, reason: 'Heat' })
    ).rejects.toThrow('slot id not found');
  });

  it('apply changes the slot, marks it moved and stores the snapshot', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    const applied = await repo.apply(s.id);
    expect(applied).toMatchObject({ state: 'applied', previousSnapshot: slot });
    expect(applied.decidedAt).toBeInstanceOf(Date);
    expect(await repo.slot(slot.id)).toMatchObject({
      date: WED,
      durationS: 3600,
      intensity: 'moderate',
      status: 'moved',
    });
  });

  it('apply without a date change keeps the slot status', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({
      slotId: slot.id,
      proposedChange: { durationS: 1800 },
      reason: 'Short week',
    });
    await repo.apply(s.id);
    expect(await repo.slot(slot.id)).toMatchObject({ durationS: 1800, status: 'planned' });
  });

  it('apply refuses a done slot and leaves it as it was', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    await repo.linkActivity(slot.id, await insertActivity(db));
    const done = await repo.slot(slot.id);
    await expect(repo.apply(s.id)).rejects.toThrow('slot is done');
    expect(await repo.slot(slot.id)).toEqual(done);
    expect(await repo.pending(WEEK)).toHaveLength(1);
  });

  it('apply twice fails and changes nothing the second time', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    await repo.apply(s.id);
    await expect(repo.apply(s.id)).rejects.toThrow('state is applied');
    expect(await repo.pending(WEEK)).toEqual([]);
  });

  it('undo restores the exact original slot row', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    await repo.apply(s.id);
    const undone = await repo.undo(s.id);
    expect(await repo.slot(slot.id)).toEqual(slot);
    expect(undone).toMatchObject({ state: 'pending', decidedAt: null, previousSnapshot: null });
  });

  it('keep marks the suggestion kept, leaves the slot alone and blocks apply', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    expect(await repo.keep(s.id)).toMatchObject({ state: 'kept' });
    expect(await repo.slot(slot.id)).toEqual(slot);
    await expect(repo.apply(s.id)).rejects.toThrow('state is kept');
  });

  it('undo of a kept suggestion returns it to pending, and it can then be applied', async () => {
    const { repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    await repo.keep(s.id);
    expect(await repo.undo(s.id)).toMatchObject({ state: 'pending', decidedAt: null });
    expect(await repo.apply(s.id)).toMatchObject({ state: 'applied' });
  });

  it('refuses to undo an applied suggestion while a later one on the same slot is applied', async () => {
    const { repo, slot } = await setup();
    const first = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    const second = await repo.propose({
      slotId: slot.id,
      proposedChange: { sport: 'cycling' },
      reason: 'Bike instead',
    });
    await repo.apply(first.id);
    await repo.apply(second.id);
    await expect(repo.undo(first.id)).rejects.toThrow('undo it first');

    await repo.undo(second.id);
    await repo.undo(first.id);
    expect(await repo.slot(slot.id)).toEqual(slot);
  });

  it('a failed apply (missing slot) leaves the suggestion pending', async () => {
    const { db, repo, slot } = await setup();
    const s = await repo.propose({ slotId: slot.id, proposedChange: CHANGE, reason: 'Rain' });
    await db.delete(planSlot).where(eq(planSlot.id, slot.id));
    await expect(repo.apply(s.id)).rejects.toThrow('slot id not found');
    expect(await repo.pending(WEEK)).toEqual([]);
    const [row] = await db.select().from(planSuggestion).where(eq(planSuggestion.id, s.id));
    expect(row).toMatchObject({ state: 'pending', decidedAt: null });
  });

  it('rejects unknown suggestion ids for apply, keep and undo', async () => {
    const { repo } = await setup();
    await expect(repo.apply(UNKNOWN_ID)).rejects.toThrow('suggestion id not found');
    await expect(repo.keep(UNKNOWN_ID)).rejects.toThrow('suggestion id not found');
    await expect(repo.undo(UNKNOWN_ID)).rejects.toThrow('suggestion id not found');
  });
});

describe('plan slot edits', () => {
  it('changes only the given fields and keeps the rest', async () => {
    const { repo, slot } = await setup();
    const row = await repo.updateSlot(slot.id, { intensity: 'hard' });
    expect(row).toMatchObject({ intensity: 'hard', sport: 'running', durationS: 2700, date: TUE });
  });

  it('clears an optional field when given null', async () => {
    const { repo, slot } = await setup();
    const row = await repo.updateSlot(slot.id, { durationS: null, sessionType: null });
    expect(row).toMatchObject({ durationS: null, sessionType: null });
  });

  it('moves the slot to the week of a new date', async () => {
    const { repo, slot } = await setup();
    const NEXT = '2030-03-11'; // Monday of the following week
    const row = await repo.updateSlot(slot.id, { date: NEXT });
    expect(row).toMatchObject({ date: NEXT, weekStart: NEXT });
    expect(await repo.slotsForWeek(WEEK)).toHaveLength(0);
  });

  it('refuses a done slot and leaves it as it was', async () => {
    const { repo, slot } = await setup();
    await repo.setSlotStatus(slot.id, 'done');
    await expect(repo.updateSlot(slot.id, { sport: 'cycling' })).rejects.toThrow(PlanStateError);
    expect(await repo.slot(slot.id)).toMatchObject({ sport: 'running', status: 'done' });
  });

  it('rejects an unknown field, an empty edit and a bad value, naming the field only', async () => {
    const { repo, slot } = await setup();
    await expect(repo.updateSlot(slot.id, { status: 'done' })).rejects.toThrow(
      'status is not a session field'
    );
    await expect(repo.updateSlot(slot.id, {})).rejects.toThrow('changes no field');
    await expect(repo.updateSlot(slot.id, { durationS: 1.5 })).rejects.toThrow('durationS');
    await expect(repo.updateSlot(slot.id, { intensity: 'max' })).rejects.toThrow('intensity');
    await expect(repo.updateSlot(slot.id, { date: '2030-02-30' })).rejects.toThrow(DayInputError);
  });

  it('throws a not-found error for an unknown slot id', async () => {
    const { repo } = await setup();
    await expect(repo.updateSlot(UNKNOWN_ID, { sport: 'x' })).rejects.toThrow('slot id not found');
  });

  it('deletes a planned slot and cascades its forecast and suggestions', async () => {
    const { db, repo, slot } = await setup();
    await repo.recordForecast(
      slot.id,
      { fetchedAt: new Date('2030-03-05T12:00:00Z'), tempC: 20 },
      DEFAULT_WEATHER_LIMITS
    );
    await repo.propose({
      slotId: slot.id,
      proposedChange: CHANGE,
      reason: 'Rain',
      metricsUsed: METRIC,
    });
    await repo.deleteSlot(slot.id);
    expect(await repo.slot(slot.id)).toBeUndefined();
    expect(
      await db.select().from(planSuggestion).where(eq(planSuggestion.slotId, slot.id))
    ).toEqual([]);
    expect(await repo.forecastFor(slot.id)).toBeUndefined();
  });

  it('refuses to delete a done slot', async () => {
    const { repo, slot } = await setup();
    await repo.setSlotStatus(slot.id, 'done');
    await expect(repo.deleteSlot(slot.id)).rejects.toThrow(PlanStateError);
    expect(await repo.slot(slot.id)).toBeDefined();
  });

  it('throws a not-found error when deleting an unknown slot', async () => {
    const { repo } = await setup();
    await expect(repo.deleteSlot(UNKNOWN_ID)).rejects.toThrow('slot id not found');
  });
});

describe('weather forecasts', () => {
  const NOW = new Date('2030-03-05T12:00:00Z');
  const minutesBefore = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

  it('stores one row per slot and judges it against the limits', async () => {
    const { repo, slot } = await setup();
    const ok = await repo.recordForecast(
      slot.id,
      { fetchedAt: NOW, tempC: 20, precipMm: 0 },
      DEFAULT_WEATHER_LIMITS
    );
    expect(ok.ok).toBe(true);
    const wet = await repo.recordForecast(
      slot.id,
      { fetchedAt: NOW, tempC: 20, precipMm: 1.2 },
      DEFAULT_WEATHER_LIMITS
    );
    expect(wet.ok).toBe(false);
    expect(await repo.forecastFor(slot.id)).toMatchObject({ precipMm: 1.2, ok: false });
  });

  it('rejects a limit where min exceeds max and a bad forecast value', async () => {
    const { repo, slot } = await setup();
    await expect(
      repo.recordForecast(
        slot.id,
        { fetchedAt: NOW, tempC: 20 },
        { noRain: true, minC: 30, maxC: 5 }
      )
    ).rejects.toThrow('must not exceed maxC');
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: NOW, precipMm: -1 }, DEFAULT_WEATHER_LIMITS)
    ).rejects.toThrow('non-negative');
    await expect(
      repo.recordForecast(slot.id, { fetchedAt: new Date('nope') }, DEFAULT_WEATHER_LIMITS)
    ).rejects.toThrow('valid date');
  });

  it('needsRecheck lists only forecasts older than 6 hours', async () => {
    const { repo, slot } = await setup();
    const fresh = await repo.addSlot({ weekStart: WEEK, date: WED, sport: 'running' });
    const stale = slot;
    await repo.recordForecast(
      stale.id,
      { fetchedAt: minutesBefore(6 * 60 + 1), tempC: 10 },
      DEFAULT_WEATHER_LIMITS
    );
    await repo.recordForecast(
      fresh.id,
      { fetchedAt: minutesBefore(5 * 60 + 59), tempC: 10 },
      DEFAULT_WEATHER_LIMITS
    );
    const due = await repo.needsRecheck(NOW);
    expect(due.map((r) => r.slotId)).toEqual([stale.id]);
  });
});

describe('weekly load', () => {
  it('sums load by Monday-to-Sunday week across a year boundary', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    const plan = planRepo(db);
    // Outside the range: must not appear.
    await activities.upsert('a-outside', { date: '2030-11-30', trainingLoad: 999 });
    // Week of Mon 2030-12-30: Tue 12-31 (load 100), Wed 01-01 (no load), Thu 01-02 (load 50).
    await activities.upsert('a-1', { date: '2030-12-31', trainingLoad: 100 });
    await activities.upsert('a-2', { date: '2031-01-01', trainingLoad: null });
    await activities.upsert('a-3', { date: '2031-01-02', trainingLoad: 50 });
    // Week of Mon 2031-01-06, with one activity. The week after it has none and is omitted.
    await activities.upsert('a-4', { date: '2031-01-07', trainingLoad: 40 });
    // Week of Mon 2030-12-02 with only a missing load: load is null, not 0.
    await activities.upsert('a-5', { date: '2030-12-03', trainingLoad: null });

    expect(await plan.weeklyLoad('2030-12-01', '2031-01-31')).toEqual([
      { weekStart: '2030-12-02', load: null, activities: 1, missingLoad: 1 },
      { weekStart: '2030-12-30', load: 150, activities: 3, missingLoad: 1 },
      { weekStart: '2031-01-06', load: 40, activities: 1, missingLoad: 0 },
    ]);
  });

  it('returns no weeks for a range with no activity', async () => {
    const plan = planRepo(await createTestDb());
    expect(await plan.weeklyLoad('2030-06-01', '2030-06-30')).toEqual([]);
  });
});

describe('day helpers for plan weeks', () => {
  it('finds the Monday on or before a day, across a year boundary', () => {
    expect(mondayOf('2030-03-04')).toBe('2030-03-04');
    expect(mondayOf('2030-03-10')).toBe('2030-03-04');
    expect(mondayOf('2031-01-01')).toBe('2030-12-30');
    expect(addDays('2030-12-31', 1)).toBe('2031-01-01');
  });
});

describe('weather limits setting', () => {
  it('stores and reads the weather limits', async () => {
    const settings = settingsRepo(await createTestDb());
    await settings.set('weather.limits', DEFAULT_WEATHER_LIMITS);
    expect(await settings.get('weather.limits')).toEqual(DEFAULT_WEATHER_LIMITS);
  });
});
