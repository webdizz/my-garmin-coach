/** @jest-environment node */
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { planRepo } from '../repos/plan';

// Synthetic data only. Dates are in 2030.
const MIXED_WEEK = '2030-03-04'; // Monday
const NULL_WEEK = '2030-03-11'; // Monday

describe('planRepo.weeklyLoad null-load rules', () => {
  it('sums known loads and counts the activity with no load as missing', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    await activities.upsert('synthetic-known', { date: '2030-03-05', trainingLoad: 80 });
    await activities.upsert('synthetic-null', { date: '2030-03-06', trainingLoad: null });

    const weeks = await planRepo(db).weeklyLoad('2030-03-04', '2030-03-10');

    expect(weeks).toEqual([{ weekStart: MIXED_WEEK, load: 80, activities: 2, missingLoad: 1 }]);
  });

  it('returns load null, not 0, for a week where every activity has no load', async () => {
    const db = await createTestDb();
    const activities = activityRepo(db);
    await activities.upsert('synthetic-a', { date: '2030-03-12', trainingLoad: null });
    await activities.upsert('synthetic-b', { date: '2030-03-13', trainingLoad: null });

    const weeks = await planRepo(db).weeklyLoad('2030-03-11', '2030-03-17');

    expect(weeks).toEqual([{ weekStart: NULL_WEEK, load: null, activities: 2, missingLoad: 2 }]);
  });

  it('omits weeks with no activity', async () => {
    const db = await createTestDb();
    await activityRepo(db).upsert('synthetic-far', { date: '2030-03-26', trainingLoad: 50 });

    const weeks = await planRepo(db).weeklyLoad('2030-03-04', '2030-03-31');

    expect(weeks).toEqual([{ weekStart: '2030-03-25', load: 50, activities: 1, missingLoad: 0 }]);
  });
});
