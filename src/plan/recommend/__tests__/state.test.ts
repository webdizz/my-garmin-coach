/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { dailyMetricRepo, sleepNightRepo } from '@/db/repos/daily-metrics';
import { getTodayOptions, LIBRARY_EMPTY_NOTE } from '../state';

// Synthetic data only: an empty database, fixed clock.
jest.mock('server-only', () => ({}));

const NOW = new Date(2030, 2, 10, 9, 0, 0);
const PRIOR = ['2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08', '2030-03-09'];

describe('getTodayOptions', () => {
  it('with no history gives rest and one explore, with the library note', async () => {
    const db = await createTestDb();
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.asOf).toBe('2030-03-10');
    expect(state.options.map((o) => o.source).sort()).toEqual(['explore', 'rest']);
    expect(state.note).toBe(LIBRARY_EMPTY_NOTE);
    expect(state.options.filter((o) => o.source === 'explore')).toHaveLength(1);
  });

  it('caps at low-impact flush when today is 0.9 kg above the 7-day minimum', async () => {
    const db = await createTestDb();
    const repo = dailyMetricRepo(db);
    for (const date of PRIOR) await repo.upsert(date, { morningWeightG: 80000 });
    await repo.upsert('2030-03-10', { morningWeightG: 80900 });

    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.max).toBe('easy');
    expect(state.ceiling.impactFlush).toBe(true);
    expect(state.ceiling.causes).toContain('weight spike vs 7-day minimum');
  });

  it('does not cap when today is 0.1 kg above the 7-day minimum', async () => {
    const db = await createTestDb();
    const repo = dailyMetricRepo(db);
    for (const date of PRIOR) await repo.upsert(date, { morningWeightG: 80000 });
    await repo.upsert('2030-03-10', { morningWeightG: 80100 });

    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.causes.some((c) => c.includes('weight spike'))).toBe(false);
    expect(state.ceiling.impactFlush).toBe(false);
  });

  it('does not cap when today has no morning weight', async () => {
    const db = await createTestDb();
    const repo = dailyMetricRepo(db);
    for (const date of PRIOR) await repo.upsert(date, { morningWeightG: 80000 });

    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.causes.some((c) => c.includes('weight spike'))).toBe(false);
    expect(state.ceiling.impactFlush).toBe(false);
  });

  describe('sleep gate (GC-51)', () => {
    it('caps at moderate with a 45 min duration when last night was 5 h', async () => {
      const db = await createTestDb();
      await sleepNightRepo(db).upsert('2030-03-10', { sleepSeconds: 18000 });

      const state = await getTodayOptions(db, { now: NOW });
      expect(state.ceiling.max).toBe('moderate');
      expect(state.ceiling.maxDurationS).toBe(2700);
      expect(state.ceiling.causes).toContain('short sleep last night');
    });

    it('gives no short-sleep or sleep-window cause for 7 h 47 m with ALIGNED', async () => {
      const db = await createTestDb();
      await sleepNightRepo(db).upsert('2030-03-10', {
        sleepSeconds: 28000,
        alignmentStatus: 'ALIGNED',
      });

      const state = await getTodayOptions(db, { now: NOW });
      expect(state.ceiling.causes.some((c) => c.includes('short sleep'))).toBe(false);
      expect(state.ceiling.causes.some((c) => c.includes('sleep window'))).toBe(false);
      expect(state.ceiling.maxDurationS).toBeNull();
    });

    it('gives no cap when only yesterday has a short sleep row', async () => {
      const db = await createTestDb();
      await sleepNightRepo(db).upsert('2030-03-09', { sleepSeconds: 18000 });

      const state = await getTodayOptions(db, { now: NOW });
      expect(state.ceiling.causes.some((c) => c.includes('short sleep'))).toBe(false);
      expect(state.ceiling.maxDurationS).toBeNull();
    });
  });
});
