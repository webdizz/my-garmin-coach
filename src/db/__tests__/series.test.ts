/** @jest-environment node */
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { dailyMetricRepo, vo2maxRepo } from '../repos/daily-metrics';
import { addDays } from '../repos/day';
import { activityLoadQuery, seriesRepo } from '../repos/series';

// Synthetic data only. Dates are in 2030.
const START = '2030-01-01';
const HRV_GAP = '2030-03-10';
const RHR_GAP = '2030-03-12';
const hrvOf = (i: number) => 40 + (i % 10);
const rhrOf = (i: number) => 50 + (i % 5);

async function seedDaily(days: number) {
  const db = await createTestDb();
  const repo = dailyMetricRepo(db);
  for (let i = 0; i < days; i++) {
    const date = addDays(START, i);
    await repo.upsert(date, {
      hrvLastNight: date === HRV_GAP ? null : hrvOf(i),
      restingHr: date === RHR_GAP ? null : rhrOf(i),
    });
  }
  return db;
}

describe('seriesRepo hrv and restingHr', () => {
  it('returns 30 daily points with a null on the gap day', async () => {
    const points = await seriesRepo(await seedDaily(120)).hrv('2030-03-01', '2030-03-30', 'day');
    expect(points).toHaveLength(30);
    expect(points.find((p) => p.date === HRV_GAP)).toEqual({ date: HRV_GAP, value: null });
    const day = '2030-03-05';
    const i = 63; // days from 2030-01-01
    expect(points.find((p) => p.date === day)).toEqual({ date: day, value: hrvOf(i) });
  });

  it('reads resting HR with null on its gap day', async () => {
    const points = await seriesRepo(await seedDaily(120)).restingHr(
      '2030-03-01',
      '2030-03-30',
      'day'
    );
    expect(points.find((p) => p.date === RHR_GAP)).toEqual({ date: RHR_GAP, value: null });
    expect(points.find((p) => p.date === '2030-03-05')).toEqual({
      date: '2030-03-05',
      value: rhrOf(63),
    });
  });

  it('keys weekly buckets by Monday only', async () => {
    const points = await seriesRepo(await seedDaily(120)).hrv('2030-01-01', '2030-03-31', 'week');
    expect(points.length).toBeGreaterThan(10);
    expect(points.every((p) => new Date(`${p.date}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
  });

  it('is null after the data tail at week grain', async () => {
    const points = await seriesRepo(await seedDaily(330)).hrv('2030-01-01', '2030-12-31', 'week');
    expect(points.find((p) => p.date === '2030-11-25')?.value).not.toBeNull();
    const after = points.filter((p) => p.date >= '2030-12-02');
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((p) => p.value === null)).toBe(true);
  });

  it('rejects a bad date', async () => {
    await expect(seriesRepo(await createTestDb()).hrv('nope', '2030-01-02', 'day')).rejects.toThrow(
      'from must be YYYY-MM-DD'
    );
  });
});

describe('seriesRepo vo2max', () => {
  it('uses running readings only when running is present', async () => {
    const db = await createTestDb();
    const repo = vo2maxRepo(db);
    await repo.upsert('2030-03-05', { vo2Max: 50, sport: 'running' });
    await repo.upsert('2030-03-07', { vo2Max: 60, sport: 'cycling' });
    await repo.upsert('2030-03-14', { vo2Max: 70, sport: 'cycling' });
    expect(await seriesRepo(db).vo2max('2030-03-04', '2030-03-17', 'week')).toEqual([
      { date: '2030-03-04', value: 50 },
      { date: '2030-03-11', value: null },
    ]);
  });

  it('is all null when no preferred sport is present', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert('2030-03-05', { vo2Max: 60, sport: 'cycling' });
    expect(await seriesRepo(db).vo2max('2030-03-04', '2030-03-10', 'week')).toEqual([
      { date: '2030-03-04', value: null },
    ]);
  });
});

describe('seriesRepo trainingLoad', () => {
  it('sums load by day and week', async () => {
    const db = await createTestDb();
    const repo = activityRepo(db);
    await repo.upsert('1', {
      date: '2030-03-04',
      startTime: '2030-03-04 07:00:00',
      trainingLoad: 100,
    });
    await repo.upsert('2', {
      date: '2030-03-04',
      startTime: '2030-03-04 18:00:00',
      trainingLoad: 50,
    });
    await repo.upsert('3', {
      date: '2030-03-06',
      startTime: '2030-03-06 07:00:00',
      trainingLoad: null,
    });
    expect(await seriesRepo(db).trainingLoad('2030-03-04', '2030-03-06', 'day')).toEqual([
      { date: '2030-03-04', value: 150 },
      { date: '2030-03-05', value: null },
      { date: '2030-03-06', value: null },
    ]);
    expect(await seriesRepo(db).trainingLoad('2030-03-04', '2030-03-10', 'week')).toEqual([
      { date: '2030-03-04', value: 150 },
    ]);
  });

  it('plans the activity range read on activity_start_time_idx', async () => {
    const db = await createTestDb();
    const repo = activityRepo(db);
    for (let i = 0; i < 40; i++) {
      const date = addDays('2030-01-01', i);
      await repo.upsert(`g${i}`, { date, startTime: `${date} 07:00:00`, trainingLoad: i });
    }
    const { sql, params } = activityLoadQuery(db, '2030-01-05', '2030-01-20').toSQL();
    const res = await db.$client.execute({
      sql: `EXPLAIN QUERY PLAN ${sql}`,
      args: params as never,
    });
    const plan = res.rows.map((r) => r.detail as string).join('\n');
    expect(plan).toContain('activity_start_time_idx');
  });
});
