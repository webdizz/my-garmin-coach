/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { dailyMetricRepo, sleepNightRepo, vo2maxRepo } from '@/db/repos/daily-metrics';
import { syncRunRepo } from '@/db/repos/sync-run';
import { addDays } from '@/metrics/dates';
import { getTodayState, greetingFor } from '../state';

// Synthetic data only. Dates are in 2030 and "now" is fixed, so the assertions do not depend on the clock.
jest.mock('server-only', () => ({}));

const NOW = new Date(2030, 2, 10, 12, 0, 0);
const ASOF = '2030-03-10';
const day = (offset: number) => addDays(ASOF, offset);

type Db = Awaited<ReturnType<typeof createTestDb>>;

/** Seeds `count` days ending on `asOf` (or the day before, when `includeToday` is false). */
async function seedHistory(db: Db, count: number, includeToday = true) {
  const last = includeToday ? 0 : -1;
  for (let i = count - 1; i >= 0; i--) {
    const d = day(last - i);
    await dailyMetricRepo(db).upsert(d, { hrvLastNight: 50, restingHr: 52 });
    await sleepNightRepo(db).upsert(d, { sleepSeconds: 26000, score: 80, deepSeconds: 5040 });
    await activityRepo(db).upsert(`act-${d}`, { date: d, trainingLoad: 30 });
  }
}

describe('getTodayState', () => {
  it('assesses strict today with enough history: score, tiles and a full 30-day chart', async () => {
    const db = await createTestDb();
    await seedHistory(db, 35);
    const state = await getTodayState(db, { running: false, now: NOW });

    expect(state.asOf).toBe(ASOF);
    expect(state.readiness.score).not.toBeNull();
    expect(state.tiles.hrv).toEqual({ value: 50, delta: 0 });
    expect(state.tiles.sleep).toEqual({ seconds: 26000, score: 80, deepSeconds: 5040 });
    expect(state.tiles.rhr).toEqual({ value: 52, delta: 0 });
    expect(state.rhr.values).toHaveLength(30);
    expect(state.rhr.values.every((v) => v === 52)).toBe(true);
    expect(state.rhr.band).toEqual([52, 52]);
    expect(state.load.ratio).not.toBeNull();
    expect(state.sync.state).toBe('never');
  });

  it('thin history: no score, with the reason from the metrics module', async () => {
    const db = await createTestDb();
    await seedHistory(db, 2);
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.readiness.score).toBeNull();
    expect(state.readiness.reason).toMatch(/Not enough data/);
  });

  it('empty database: every number is null and nothing is invented', async () => {
    const state = await getTodayState(await createTestDb(), { running: false, now: NOW });
    expect(state.readiness.score).toBeNull();
    expect(state.tiles.hrv.value).toBeNull();
    expect(state.tiles.sleep.seconds).toBeNull();
    expect(state.tiles.rhr.value).toBeNull();
    expect(state.tiles.vo2max.value).toBeNull();
    expect(state.rhr.values.every((v) => v === null)).toBe(true);
    expect(state.rhr.band).toBeNull();
    expect(state.load.ratio).toBeNull();
    expect(state.signals).toEqual([]);
  });

  it('missing today: still assesses today, and today’s tiles are null, not yesterday’s', async () => {
    const db = await createTestDb();
    await seedHistory(db, 35, false);
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.asOf).toBe(ASOF);
    expect(state.tiles.hrv.value).toBeNull();
    expect(state.tiles.hrv.delta).toBeNull();
    expect(state.tiles.sleep.seconds).toBeNull();
    expect(state.tiles.rhr.value).toBeNull();
    expect(state.rhr.values[29]).toBeNull();
    expect(state.rhr.values[28]).toBe(52);
  });

  it('VO₂max: latest reading and change against the reading on or before 30 days ago', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-38), { vo2Max: 50, sport: 'generic' });
    await vo2maxRepo(db).upsert(day(-5), { vo2Max: 52, sport: 'generic' });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.vo2max).toEqual({ value: 52, sport: 'generic', date: day(-5), delta30d: 2 });
  });

  it('VO₂max with only a recent reading has no 30-day change', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-3), { vo2Max: 51, sport: 'generic' });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.vo2max.value).toBe(51);
    expect(tiles.vo2max.delta30d).toBeNull();
  });

  it('reports a failed last run in the sync state', async () => {
    const db = await createTestDb();
    const run = await syncRunRepo(db).start('schedule');
    await syncRunRepo(db).finish(run.id, { error: 'timeout' });
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.sync.state).toBe('error');
  });

  it('plain data: the state survives a JSON round trip unchanged', async () => {
    const db = await createTestDb();
    await seedHistory(db, 35);
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe('greetingFor', () => {
  it('uses the local hour: morning before noon, afternoon before 18:00, evening after', () => {
    expect(greetingFor(8)).toBe('Good morning');
    expect(greetingFor(12)).toBe('Good afternoon');
    expect(greetingFor(17)).toBe('Good afternoon');
    expect(greetingFor(18)).toBe('Good evening');
    expect(greetingFor(23)).toBe('Good evening');
  });
});
