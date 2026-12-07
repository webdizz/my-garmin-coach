/** @jest-environment node */
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import { seriesRepo } from '../repos/series';

// Synthetic data only. Dates are in 2030.
async function seed(rows: { id: string; date: string | null; load: number | null }[]) {
  const db = await createTestDb();
  const repo = activityRepo(db);
  for (const r of rows) {
    await repo.upsert(r.id, {
      date: r.date,
      startTime: r.date === null ? null : `${r.date}T0${rows.indexOf(r) % 9}:00:00`,
      trainingLoad: r.load,
    });
  }
  return db;
}

describe('seriesRepo trainingLoad null rules', () => {
  it('sums known load, nulls all-null days and days without activities', async () => {
    const db = await seed([
      { id: 'a1', date: '2030-03-10', load: 40 },
      { id: 'a2', date: '2030-03-10', load: null },
      { id: 'a3', date: '2030-03-11', load: null },
      { id: 'a4', date: null, load: 99 },
    ]);
    expect(await seriesRepo(db).trainingLoad('2030-03-10', '2030-03-12', 'day')).toEqual([
      { date: '2030-03-10', value: 40 },
      { date: '2030-03-11', value: null },
      { date: '2030-03-12', value: null },
    ]);
  });

  it('is null for a week with no known load', async () => {
    const db = await seed([
      { id: 'b1', date: '2030-03-04', load: null },
      { id: 'b2', date: '2030-03-05', load: null },
    ]);
    expect(await seriesRepo(db).trainingLoad('2030-03-04', '2030-03-10', 'week')).toEqual([
      { date: '2030-03-04', value: null },
    ]);
  });
});

describe('seriesRepo trainingLoad 90 day cap', () => {
  it('rejects a 91 day span with RangeError', async () => {
    const db = await createTestDb();
    await expect(seriesRepo(db).trainingLoad('2030-01-01', '2030-04-01', 'week')).rejects.toThrow(
      RangeError
    );
  });

  it('accepts a 90 day span', async () => {
    const db = await createTestDb();
    await expect(
      seriesRepo(db).trainingLoad('2030-01-01', '2030-03-31', 'week')
    ).resolves.toBeDefined();
  });
});
