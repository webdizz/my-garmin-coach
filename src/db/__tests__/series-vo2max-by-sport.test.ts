/** @jest-environment node */
import { createTestDb } from '../testing';
import { vo2maxRepo } from '../repos/daily-metrics';
import { seriesRepo } from '../repos/series';

// Synthetic data only.
describe('seriesRepo vo2maxBySport', () => {
  it('keeps each sport on its own series and drops no reading', async () => {
    const db = await createTestDb();
    const repo = vo2maxRepo(db);
    await repo.upsert('2030-03-01', { vo2Max: 50, sport: 'running' });
    await repo.upsert('2030-03-02', { vo2Max: 40, sport: 'cycling' });
    await repo.upsert('2030-03-03', { vo2Max: 51, sport: 'running' });
    const by = await seriesRepo(db).vo2maxBySport('2030-03-01', '2030-03-03', 'day');
    expect(Object.keys(by).sort()).toEqual(['cycling', 'running']);
    expect(by.running).toEqual([
      { date: '2030-03-01', value: 50 },
      { date: '2030-03-02', value: null },
      { date: '2030-03-03', value: 51 },
    ]);
    expect(by.cycling).toEqual([
      { date: '2030-03-01', value: null },
      { date: '2030-03-02', value: 40 },
      { date: '2030-03-03', value: null },
    ]);
  });

  it('files a null sport under other and omits sports with no readings', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert('2030-03-01', { vo2Max: 45 });
    const by = await seriesRepo(db).vo2maxBySport('2030-03-01', '2030-03-01', 'day');
    expect(Object.keys(by)).toEqual(['other']);
    expect(by.other).toEqual([{ date: '2030-03-01', value: 45 }]);
  });
});
