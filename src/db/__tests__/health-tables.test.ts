/** @jest-environment node */
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { DayInputError, parseDay } from '../repos/day';
import {
  dailyMetricRepo,
  fitnessAgeRepo,
  sleepNightRepo,
  vo2maxRepo,
} from '../repos/daily-metrics';

// Synthetic data only. Dates are in 2030.
const DAY = '2030-03-10';

describe('parseDay', () => {
  it('accepts a real calendar day', () => {
    expect(parseDay(DAY)).toBe(DAY);
  });

  it('rejects bad formats and impossible dates', () => {
    expect(() => parseDay('10-03-2030')).toThrow(DayInputError);
    expect(() => parseDay('2030-02-30')).toThrow('not a real date');
    expect(() => parseDay(20300310)).toThrow(DayInputError);
  });
});

describe('dailyMetricRepo', () => {
  it('merges partial writes: a later HRV write keeps resting HR', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    await repo.upsert(DAY, { restingHr: 52 });
    await repo.upsert(DAY, { hrvLastNight: 48 });
    expect(await repo.get(DAY)).toMatchObject({ restingHr: 52, hrvLastNight: 48 });
  });

  it('stores null as NULL, never as 0', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    await repo.upsert(DAY, { restingHr: 52 });
    await repo.upsert(DAY, { restingHr: null });
    expect((await repo.get(DAY))?.restingHr).toBeNull();
  });

  it('keeps a column when the patch leaves it undefined', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    await repo.upsert(DAY, { steps: 9000 });
    await repo.upsert(DAY, {});
    expect((await repo.get(DAY))?.steps).toBe(9000);
  });

  it('rejects negative values, naming the field only', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    await expect(repo.upsert(DAY, { steps: -1 })).rejects.toThrow(
      'steps must be a non-negative number'
    );
  });

  it('returns an inclusive range oldest first', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    await repo.upsert('2030-03-12', { steps: 3 });
    await repo.upsert('2030-03-10', { steps: 1 });
    await repo.upsert('2030-03-20', { steps: 9 });
    const rows = await repo.range('2030-03-10', '2030-03-12');
    expect(rows.map((r) => r.date)).toEqual(['2030-03-10', '2030-03-12']);
  });
});

describe('sleepNightRepo', () => {
  it('upserts a night and reads it back', async () => {
    const repo = sleepNightRepo(await createTestDb());
    await repo.upsert(DAY, { sleepSeconds: 25200, score: 81 });
    await repo.upsert(DAY, { score: 82 });
    expect(await repo.get(DAY)).toMatchObject({ sleepSeconds: 25200, score: 82 });
    expect(await repo.range(DAY, DAY)).toHaveLength(1);
  });

  it('round-trips the sleep start and end local timestamps', async () => {
    const repo = sleepNightRepo(await createTestDb());
    await repo.upsert(DAY, { sleepStartLocalMs: 1_000_000, sleepEndLocalMs: 2_000_000 });
    expect(await repo.get(DAY)).toMatchObject({
      sleepStartLocalMs: 1_000_000,
      sleepEndLocalMs: 2_000_000,
    });
  });

  it('reads null sleep timestamps when a night has none', async () => {
    const repo = sleepNightRepo(await createTestDb());
    await repo.upsert(DAY, { sleepSeconds: 25200 });
    const row = await repo.get(DAY);
    expect(row?.sleepStartLocalMs).toBeNull();
    expect(row?.sleepEndLocalMs).toBeNull();
  });
});

describe('vo2maxRepo and fitnessAgeRepo', () => {
  it('overwrites one reading per day', async () => {
    const db = await createTestDb();
    const repo = vo2maxRepo(db);
    await repo.upsert(DAY, { vo2Max: 50, sport: 'RUNNING' });
    await repo.upsert(DAY, { vo2Max: 51 });
    expect(await repo.range(DAY, DAY)).toEqual([
      expect.objectContaining({ vo2Max: 51, sport: 'RUNNING' }),
    ]);
  });

  it('accepts an empty patch for vo2max and fitness age without throwing', async () => {
    const db = await createTestDb();
    await expect(vo2maxRepo(db).upsert(DAY, {})).resolves.toBeUndefined();
    await expect(fitnessAgeRepo(db).upsert(DAY, {})).resolves.toBeUndefined();
    expect(await vo2maxRepo(db).range(DAY, DAY)).toHaveLength(1);
    expect(await fitnessAgeRepo(db).get(DAY)).toBeDefined();
  });

  it('stores fractional fitness age as-is', async () => {
    const repo = fitnessAgeRepo(await createTestDb());
    await repo.upsert(DAY, { fitnessAge: 37.14 });
    expect((await repo.get(DAY))?.fitnessAge).toBeCloseTo(37.14);
  });

  it('stores fitness age per day', async () => {
    const repo = fitnessAgeRepo(await createTestDb());
    await repo.upsert(DAY, { fitnessAge: 36, chronologicalAge: 40 });
    expect(await repo.get(DAY)).toMatchObject({ fitnessAge: 36, chronologicalAge: 40 });
  });
});

describe('activityRepo', () => {
  it('upserts by Garmin id so a re-pull never duplicates an activity', async () => {
    const repo = activityRepo(await createTestDb());
    await repo.upsert('1001', { date: DAY, durationS: 3000 });
    await repo.upsert('1001', { date: DAY, durationS: 3100 });
    const rows = await repo.range(DAY, DAY);
    expect(rows).toHaveLength(1);
    expect(rows[0].durationS).toBe(3100);
  });

  it('allows an activity with only a Garmin id (sport-dependent payloads)', async () => {
    const repo = activityRepo(await createTestDb());
    await expect(repo.upsert('1002', {})).resolves.toBeUndefined();
    // No date, so it is outside every day range.
    expect(await repo.range(DAY, DAY)).toEqual([]);
  });

  it('rejects an empty id and a bad date', async () => {
    const repo = activityRepo(await createTestDb());
    await expect(repo.upsert('', {})).rejects.toThrow('garminId is required');
    await expect(repo.upsert('1003', { date: '2030-02-30' })).rejects.toThrow(DayInputError);
  });

  it('round-trips teLabel (migration 0006), keeps null, and overwrites on re-pull', async () => {
    const repo = activityRepo(await createTestDb());
    await repo.upsert('1004', { date: DAY, teLabel: 'AEROBIC_BASE' });
    await repo.upsert('1005', { date: DAY });
    expect((await repo.range(DAY, DAY)).map((r) => [r.garminId, r.teLabel])).toEqual([
      ['1004', 'AEROBIC_BASE'],
      ['1005', null],
    ]);
    await repo.upsert('1004', { date: DAY, teLabel: 'VO2MAX' });
    const row = (await repo.range(DAY, DAY)).find((r) => r.garminId === '1004');
    expect(row?.teLabel).toBe('VO2MAX');
  });
});
