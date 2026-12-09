/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { planRepo } from '@/db/repos/plan';
import { settingsRepo } from '@/db/repos/settings';
import { youProfileRepo } from '@/db/repos/you-profile';
import { easyShare, getPlanState, type PlanActivity } from '../state';
import { isPickOptionId } from '@/plan/pick-id';

jest.mock('server-only', () => ({}));

// Synthetic data only. Week of 4 March 2030; "today" is Tue 5 March at noon local time.
const WEEK = '2030-03-04';
const TUE = '2030-03-05';
const THU = '2030-03-07';
const SAT = '2030-03-09';
const SUN = '2030-03-10';
const NOON = new Date(2030, 2, 5, 12, 0);

const act = (
  minutes: number | null,
  intensity: PlanActivity['intensity']
): Pick<PlanActivity, 'minutes' | 'intensity'> => ({ minutes, intensity });

describe('easyShare (80/20)', () => {
  it('counts moderate as easy and hard as hard, by minutes', () => {
    expect(easyShare([act(80, 'easy'), act(20, 'moderate'), act(20, 'hard')])).toBe(83);
  });

  it('leaves out activities with no minutes or no intensity', () => {
    expect(easyShare([act(null, 'hard'), act(60, null), act(60, 'easy')])).toBe(100);
    expect(easyShare([act(60, 'hard'), act(60, null)])).toBe(0);
  });

  it('returns null when nothing can be measured', () => {
    expect(easyShare([])).toBeNull();
    expect(easyShare([act(0, 'hard')])).toBeNull();
  });
});

async function state(db: Parameters<typeof getPlanState>[0], selectedDay = TUE) {
  return getPlanState(db, { weekStart: WEEK, selectedDay, now: NOON });
}

describe('getPlanState', () => {
  it('builds the week from real activities, minutes, goal and pending suggestions', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    await activities.upsert('easy-run', {
      date: TUE,
      typeKey: 'running',
      durationS: 2700,
      distanceM: 7500,
      teAerobic: 2.0,
    });
    await activities.upsert('hard-run', {
      date: SAT,
      typeKey: 'running',
      durationS: 5400,
      teAnaerobic: 2.5,
    });
    await youProfileRepo(db).setGoal({ event: 'Half marathon', date: '2030-10-12' });

    const s = await state(db);

    expect(s.weekRange).toBe('4 – 10 Mar 2030');
    expect(s.days).toHaveLength(7);
    expect(s.dayMinutes[1]).toBe(45);
    expect(s.dayMinutes[5]).toBe(90);
    expect(s.totalMinutes).toBe(135);
    expect(s.easyPercent).toBe(33);
    expect(s.goal).toEqual({ event: 'Half marathon', date: '2030-10-12' });
    expect(s.pendingSuggestions).toEqual([]);
    expect(s.days[1]?.activities[0]).toMatchObject({
      typeKey: 'running',
      family: 'run',
      minutes: 45,
      distanceKm: 7.5,
      intensity: 'easy',
      matchedPick: false,
    });
  });

  it('reads a sub-minute duration as no duration, not "0 min"', async () => {
    const db = await createTestDb();
    await activityRepo(db).upsert('short', { date: TUE, typeKey: 'walking', durationS: 30 });
    const s = await state(db);
    expect(s.days[1]?.activities[0]?.minutes).toBeNull();
    expect(s.totalMinutes).toBe(0);
  });

  it('adds no activity for a pick, and shows the real activity instead', async () => {
    const db = await createTestDb();
    await planRepo(db).pickToday(
      {
        date: TUE,
        sport: 'ride',
        sessionType: 'ride-vo2',
        durationS: 3600,
      },
      isPickOptionId
    );
    const s = await state(db);
    expect(s.days[1]?.activities).toEqual([]);
    expect(s.todayPick).toMatchObject({
      id: 'ride-vo2',
      family: 'ride',
      minutes: 60,
      status: 'planned',
    });
  });

  it('does not mark an activity linked to a slot that is not done', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    await activities.upsert('run', { date: TUE, typeKey: 'running', durationS: 1800 });
    const [run] = await activities.range(TUE, TUE);
    const repo = planRepo(db);
    const pick = await repo.pickToday(
      { date: TUE, sport: 'run', sessionType: 'run-tempo' },
      isPickOptionId
    );
    await repo.linkActivity(pick.id, run.id);
    await repo.setSlotStatus(pick.id, 'planned');
    const s = await state(db);
    expect(s.todayPick).toMatchObject({ slotId: pick.id, status: 'planned' });
    expect(s.days[1]?.activities[0]?.matchedPick).toBe(false);
  });

  it('marks the activity that a matched pick was linked to', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    await activities.upsert('run', { date: TUE, typeKey: 'running', durationS: 1800 });
    const pick = await planRepo(db).pickToday(
      {
        date: TUE,
        sport: 'run',
        sessionType: 'run-tempo',
      },
      isPickOptionId
    );
    await planRepo(db).matchDone(TUE, (t) => (t === 'running' ? 'run' : null), isPickOptionId);
    const s = await state(db);
    expect(s.todayPick).toMatchObject({ id: 'run-tempo', slotId: pick.id, status: 'done' });
    expect(s.days[1]?.activities[0]?.matchedPick).toBe(true);
  });

  it('shows today’s pick on the first and last day of the week, and not after it', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday({ date: WEEK, sport: 'run', sessionType: 'run-tempo' }, isPickOptionId);
    const firstDay = await getPlanState(db, {
      weekStart: WEEK,
      selectedDay: WEEK,
      now: new Date(2030, 2, 4, 12, 0),
    });
    expect(firstDay.todayPick).toMatchObject({ id: 'run-tempo' });

    await repo.pickToday({ date: SUN, sport: 'run', sessionType: 'run-hills' }, isPickOptionId);
    const lastDay = await getPlanState(db, {
      weekStart: WEEK,
      selectedDay: SUN,
      now: new Date(2030, 2, 10, 12, 0),
    });
    expect(lastDay.todayPick).toMatchObject({ id: 'run-hills' });

    await repo.pickToday(
      { date: '2030-03-11', sport: 'run', sessionType: 'run-tempo' },
      isPickOptionId
    );
    const dayAfter = await getPlanState(db, {
      weekStart: WEEK,
      selectedDay: WEEK,
      now: new Date(2030, 2, 11, 12, 0),
    });
    expect(dayAfter.todayPick).toBeNull();
  });

  it('returns no today pick when today is outside the requested week', async () => {
    const db = await createTestDb();
    await planRepo(db).pickToday(
      { date: TUE, sport: 'run', sessionType: 'run-tempo' },
      isPickOptionId
    );
    const other = await getPlanState(db, {
      weekStart: '2030-03-11',
      selectedDay: '2030-03-11',
      now: NOON,
    });
    expect(other.todayPick).toBeNull();
  });

  it('uses the stored weather limits when set', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.limits', { noRain: true, minC: 15, maxC: 28 });
    expect((await state(db)).weatherLimits).toEqual({ noRain: true, minC: 15, maxC: 28 });
  });

  it('gives each day its easy share: null with no intensity, 100 all easy, 0 all hard, mixed between', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    // TUE: all easy. SAT: all hard. THU: 45 min easy and 30 min hard, so 60% easy (40% hard).
    await activities.upsert('tue-easy', {
      date: TUE,
      typeKey: 'running',
      durationS: 2700,
      teAerobic: 2.0,
    });
    await activities.upsert('sat-hard', {
      date: SAT,
      typeKey: 'running',
      durationS: 5400,
      teAnaerobic: 2.5,
    });
    await activities.upsert('thu-easy', {
      date: THU,
      typeKey: 'running',
      durationS: 2700,
      teAerobic: 2.0,
    });
    await activities.upsert('thu-hard', {
      date: THU,
      typeKey: 'running',
      durationS: 1800,
      teAnaerobic: 2.5,
    });

    const s = await state(db);

    expect(s.dayEasyPercent[0]).toBeNull(); // Mon: no activities
    expect(s.dayEasyPercent[1]).toBe(100); // Tue: all-easy day
    expect(s.dayEasyPercent[3]).toBe(60); // Thu: mixed day, hard share 40
    expect(s.dayEasyPercent[5]).toBe(0); // Sat: all-hard day, hard share 100
  });

  it('reports no goal, no pick and an empty week', async () => {
    const s = await state(await createTestDb(), WEEK);
    expect(s.goal).toBeNull();
    expect(s.todayPick).toBeNull();
    expect(s.totalMinutes).toBe(0);
    expect(s.easyPercent).toBeNull();
    expect(s.dayEasyPercent.every((p) => p === null)).toBe(true);
  });
});
