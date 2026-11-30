import { createTestDb } from '@/db/testing';
import { planRepo } from '@/db/repos/plan';
import { settingsRepo } from '@/db/repos/settings';
import { youProfileRepo } from '@/db/repos/you-profile';
import { easyShare, getPlanState, type PlanSession } from '../state';

// Synthetic data only. Dates are in 2030.
const WEEK = '2030-03-04';
const TUE = '2030-03-05';
const SAT = '2030-03-09';

function session(minutes: number | null, intensity: PlanSession['intensity']): PlanSession {
  return {
    id: 'x',
    date: TUE,
    sport: 'running',
    sessionType: null,
    minutes,
    intensity,
    status: 'planned',
    done: false,
    forecast: null,
  };
}

describe('easyShare (80/20)', () => {
  it('is a product call: moderate counts as easy (documented in the UI)', () => {
    // 100 easy-or-moderate of 120 minutes = 83%.
    expect(easyShare([session(80, 'easy'), session(20, 'moderate'), session(20, 'hard')])).toBe(83);
  });

  it('ignores null durations and unset intensities', () => {
    expect(easyShare([session(null, 'hard'), session(60, null), session(60, 'easy')])).toBe(100);
  });

  it('returns null when no minutes carry an intensity', () => {
    expect(easyShare([])).toBeNull();
    expect(easyShare([session(0, 'hard')])).toBeNull();
  });
});

describe('getPlanState', () => {
  it('builds the week from stored slots, minutes, goal and pending suggestions', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.upsertWeek(WEEK, { status: 'active' });
    const run = await repo.addSlot({
      weekStart: WEEK,
      date: TUE,
      sport: 'running',
      durationS: 2700,
      intensity: 'easy',
    });
    await repo.addSlot({
      weekStart: WEEK,
      date: SAT,
      sport: 'running',
      durationS: 5400,
      intensity: 'hard',
    });
    await youProfileRepo(db).setGoal({ event: 'Half marathon', date: '2030-10-12' });

    const state = await getPlanState(db, { weekStart: WEEK, selectedDay: TUE, now: new Date() });

    expect(state.weekRange).toBe('4 – 10 Mar 2030');
    expect(state.days).toHaveLength(7);
    expect(state.dayMinutes[1]).toBe(45);
    expect(state.dayMinutes[5]).toBe(90);
    expect(state.totalMinutes).toBe(135);
    expect(state.easyPercent).toBe(33);
    expect(state.goal).toEqual({ event: 'Half marathon', date: '2030-10-12' });
    expect(state.pendingSuggestions).toEqual([]);
    expect(state.days[1]?.sessions[0]).toMatchObject({ id: run.id, minutes: 45, forecast: null });
  });

  it('reads a sub-minute duration as no duration, not "0 min"', async () => {
    const db = await createTestDb();
    await planRepo(db).addSlot({ weekStart: WEEK, date: TUE, sport: 'running', durationS: 30 });
    const state = await getPlanState(db, { weekStart: WEEK, selectedDay: TUE, now: new Date() });
    expect(state.days[1]?.sessions[0]?.minutes).toBeNull();
    expect(state.totalMinutes).toBe(0);
  });

  it('shows no forecast badge until a forecast row exists', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    const slot = await repo.addSlot({ weekStart: WEEK, date: TUE, sport: 'running' });
    expect(
      (await getPlanState(db, { weekStart: WEEK, selectedDay: TUE, now: new Date() })).days[1]
        ?.sessions[0]?.forecast
    ).toBeNull();
    await repo.recordForecast(
      slot.id,
      { fetchedAt: new Date('2030-03-05T06:00:00Z'), tempC: 12, precipMm: 0, precipProbPct: 10 },
      { noRain: true, minC: 3, maxC: 28 }
    );
    const withForecast = await getPlanState(db, {
      weekStart: WEEK,
      selectedDay: TUE,
      now: new Date(),
    });
    expect(withForecast.days[1]?.sessions[0]?.forecast).toEqual({ ok: true });
  });

  it('uses the stored weather limits when set', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.limits', { noRain: true, minC: 15, maxC: 28 });
    const state = await getPlanState(db, { weekStart: WEEK, selectedDay: TUE, now: new Date() });
    expect(state.weatherLimits).toEqual({ noRain: true, minC: 15, maxC: 28 });
  });

  it('reports no goal and an empty week', async () => {
    const state = await getPlanState(await createTestDb(), {
      weekStart: WEEK,
      selectedDay: WEEK,
      now: new Date(),
    });
    expect(state.goal).toBeNull();
    expect(state.totalMinutes).toBe(0);
    expect(state.easyPercent).toBeNull();
  });
});
