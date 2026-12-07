import type { Db } from '@/db/client';
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { trainingLoad } from '@/metrics/load';
import { loadTrainingLoadSeries, LOAD_DISPLAY_DAYS } from '../load-training-load';
import { addDays } from '../window';

jest.mock('server-only', () => ({}));

const dbRef: { db?: Db } = {};
const failOpen = { on: false };
jest.mock('@/db', () => ({
  getDb: () => (failOpen.on ? Promise.reject(new Error('open failed')) : Promise.resolve(dbRef.db)),
}));

const NOW = new Date(2026, 11, 30, 12);

async function seed(rows: { id: string; date: string; load: number | null }[]) {
  const repo = activityRepo(dbRef.db as Db);
  for (const r of rows) {
    await repo.upsert(r.id, {
      date: r.date,
      startTime: `${r.date}T07:00:00`,
      trainingLoad: r.load,
    });
  }
}

beforeEach(async () => {
  dbRef.db = await createTestDb();
  failOpen.on = false;
});

describe('loadTrainingLoadSeries', () => {
  it('has a null ratio when the history is under 14 days', async () => {
    await seed([
      { id: 'old', date: '2026-11-01', load: 80 },
      { id: 'new', date: '2026-12-29', load: 60 },
    ]);
    const result = await loadTrainingLoadSeries(30, NOW);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.points).toHaveLength(30);
    expect(result.points.every((p) => p.ratio === null)).toBe(true);
    expect(result.noteRequired).toBe(false);
  });

  it('matches trainingLoad per day and counts a null load as missing, not zero', async () => {
    const rows = [
      { id: 'a', date: '2026-12-01', load: 100 },
      { id: 'b', date: '2026-12-10', load: null },
      { id: 'c', date: '2026-12-20', load: 50 },
      { id: 'd', date: '2026-12-29', load: 60 },
    ];
    await seed(rows);
    const result = await loadTrainingLoadSeries(30, NOW);
    if (result.status !== 'ok') throw new Error('expected ok');
    const activities = rows.map((r) => ({ date: r.date, load: r.load }));
    for (const p of result.points) {
      expect(p.ratio).toBe(trainingLoad(activities, p.date).ratio);
    }
    expect(result.points.some((p) => typeof p.ratio === 'number')).toBe(true);
  });

  it('shows the last 90 days for 180D and asks for a note', async () => {
    await seed([
      { id: 'a', date: '2026-10-05', load: 70 },
      { id: 'b', date: '2026-12-29', load: 60 },
    ]);
    const result = await loadTrainingLoadSeries(180, NOW);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(LOAD_DISPLAY_DAYS).toBe(90);
    expect(result.displayDays).toBe(90);
    expect(result.noteRequired).toBe(true);
    expect(result.points[0].date).toBe('2026-09-28');
    expect(result.points[result.points.length - 1].date).toBe('2026-12-28');
  });

  it('asks for the span note on exactly 90 days', async () => {
    const result = await loadTrainingLoadSeries(90, NOW);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.displayDays).toBe(90);
    expect(result.noteRequired).toBe(true);
  });

  it('reads each weekly ratio as of the last in-range day of its Monday bucket', async () => {
    const TO = '2026-12-30';
    const acts: { id: string; date: string; load: number }[] = [];
    for (let i = 0; i < 75; i++) {
      acts.push({ id: `w${i}`, date: addDays('2026-08-01', i * 2), load: 40 + (i % 7) * 10 });
    }
    await seed(acts);
    const result = await loadTrainingLoadSeries(180, NOW);
    if (result.status !== 'ok') throw new Error('expected ok');
    const activities = acts.map((a) => ({ date: a.date, load: a.load }));
    expect(result.points.some((p) => p.ratio !== null)).toBe(true);
    for (const p of result.points) {
      const end = addDays(p.date, 6);
      const asOf = end > TO ? TO : end;
      expect(p.ratio).toBe(trainingLoad(activities, asOf).ratio);
    }
  });

  it('returns the error name only when the read fails', async () => {
    failOpen.on = true;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await loadTrainingLoadSeries(30, NOW);
    expect(result).toEqual({ status: 'error', errorName: 'Error' });
    expect(spy).toHaveBeenCalledWith('Training load read failed:', 'Error');
    spy.mockRestore();
  });
});
