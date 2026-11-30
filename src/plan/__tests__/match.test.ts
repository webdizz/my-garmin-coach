/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { planRepo } from '@/db/repos/plan';
import { matchPicks } from '../match';
import { isPickOptionId } from '@/plan/pick-id';

jest.mock('server-only', () => ({}));

// Synthetic data only.
const TUE = '2030-03-05';
const WED = '2030-03-06';

describe('matchPicks', () => {
  it('links open picks to same-family activities on the given days and counts them', async () => {
    const db = await createTestDb();
    const repo = planRepo(db);
    await repo.pickToday({ date: TUE, sport: 'run', sessionType: 'run-tempo' }, isPickOptionId);
    await repo.pickToday({ date: WED, sport: 'ride', sessionType: 'ride-vo2' }, isPickOptionId);
    await activityRepo(db).upsert('tue-run', { date: TUE, typeKey: 'running', durationS: 1800 });
    await activityRepo(db).upsert('wed-run', { date: WED, typeKey: 'running', durationS: 1800 });

    expect(await matchPicks(db, [TUE, WED])).toEqual({ matched: 1 });
    expect((await repo.pickFor(TUE, isPickOptionId))?.status).toBe('done');
    expect((await repo.pickFor(WED, isPickOptionId))?.status).toBe('planned');
  });

  it('returns zero for no days and never changes activities', async () => {
    const db = await createTestDb();
    await activityRepo(db).upsert('tue-run', { date: TUE, typeKey: 'running', durationS: 1800 });
    expect(await matchPicks(db, [])).toEqual({ matched: 0 });
    const rows = await db.$client.execute('select count(*) c from activity');
    expect(Number(rows.rows[0].c)).toBe(1);
  });
});
