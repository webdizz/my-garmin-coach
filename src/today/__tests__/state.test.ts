/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { dailyMetricRepo, sleepNightRepo, vo2maxRepo } from '@/db/repos/daily-metrics';
import { syncRunRepo } from '@/db/repos/sync-run';
import { addDays } from '@/metrics/dates';
import { SLEEP_PAYLOAD_GC59 } from '@/project/sleep-payload-gc59';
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
    expect(state.tiles.sleep).toEqual({
      seconds: 26000,
      score: 80,
      deepSeconds: 5040,
      deltaMin: 0,
    });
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

  it('battery tile: level at wake and overnight gain', async () => {
    const db = await createTestDb();
    await sleepNightRepo(db).upsert(ASOF, { bodyBatteryAtSleep: 34, bodyBatteryAtWake: 98 });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.battery).toEqual({ wake: 98, gain: 64 });
  });

  it('battery tile: wake level without a bedtime level has no gain', async () => {
    const db = await createTestDb();
    await sleepNightRepo(db).upsert(ASOF, { bodyBatteryAtWake: 98 });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.battery).toEqual({ wake: 98, gain: null });
  });

  it('battery tile: empty database gives null, not zero', async () => {
    const { tiles } = await getTodayState(await createTestDb(), { running: false, now: NOW });
    expect(tiles.battery).toEqual({ wake: null, gain: null });
  });

  it('sleep tile: minutes against the 7-day average, negative when short', async () => {
    const db = await createTestDb();
    await seedHistory(db, 8, false);
    await sleepNightRepo(db).upsert(ASOF, { sleepSeconds: 26000 - 2580, score: 70 });
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.tiles.sleep.deltaMin).toBeCloseTo(-43);
  });

  it('sleep tile: no delta without a baseline or without sleep today', async () => {
    const thin = await createTestDb();
    await sleepNightRepo(thin).upsert(ASOF, { sleepSeconds: 26000 });
    expect(
      (await getTodayState(thin, { running: false, now: NOW })).tiles.sleep.deltaMin
    ).toBeNull();

    const noToday = await createTestDb();
    await seedHistory(noToday, 8, false);
    expect(
      (await getTodayState(noToday, { running: false, now: NOW })).tiles.sleep.deltaMin
    ).toBeNull();
  });

  it('plain data: the state survives a JSON round trip unchanged', async () => {
    const db = await createTestDb();
    await seedHistory(db, 35);
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe('getTodayState: chart, band and labels', () => {
  it('the RHR band comes from the 7 days before today, and the axis spans data and band, skipping gaps', async () => {
    const db = await createTestDb();
    // Baseline window (yesterday back): four readings, so a baseline exists. Today is an outlier.
    const baseline: [number, number][] = [
      [-1, 48],
      [-2, 52],
      [-3, 56],
      [-4, 50],
    ];
    for (const [offset, rhr] of baseline) {
      await dailyMetricRepo(db).upsert(day(offset), { restingHr: rhr });
    }
    await dailyMetricRepo(db).upsert(day(0), { restingHr: 60 });
    const state = await getTodayState(db, { running: false, now: NOW });

    expect(state.baselines.rhr?.value).toBeCloseTo(51.5);
    expect(state.rhr.band).toEqual([48, 56]);
    // Missing days are gaps, not zeros: the axis is the data range, not 0 to 60.
    expect(state.rhr.min).toBe(48);
    expect(state.rhr.max).toBe(60);
    expect(state.rhr.values.filter((v) => v === null).length).toBe(25);
    expect(state.tiles.rhr.value).toBe(60);
    expect(state.tiles.rhr.delta).toBeCloseTo(60 - 51.5);
  });

  it('no band without a baseline, and the axis is the one reading today', async () => {
    const db = await createTestDb();
    await dailyMetricRepo(db).upsert(day(0), { restingHr: 60 });
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.rhr.band).toBeNull();
    expect(state.rhr.min).toBe(60);
    expect(state.rhr.max).toBe(60);
  });

  it('shows the date as a long weekday, day and month in British English', async () => {
    const state = await getTodayState(await createTestDb(), { running: false, now: NOW });
    expect(state.dateLabel).toBe('Sunday 10 March');
  });

  it('a VO₂max reading exactly 30 days back is the reference; one day later is not', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-30), { vo2Max: 50, sport: 'generic' });
    await vo2maxRepo(db).upsert(day(-5), { vo2Max: 52, sport: 'generic' });
    expect((await getTodayState(db, { running: false, now: NOW })).tiles.vo2max.delta30d).toBe(2);

    const later = await createTestDb();
    await vo2maxRepo(later).upsert(day(-29), { vo2Max: 50, sport: 'generic' });
    await vo2maxRepo(later).upsert(day(-5), { vo2Max: 52, sport: 'generic' });
    expect(
      (await getTodayState(later, { running: false, now: NOW })).tiles.vo2max.delta30d
    ).toBeNull();
  });

  it('the VO₂max tile reads the preferred sport only (running before generic)', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-40), { vo2Max: 47, sport: 'running' });
    await vo2maxRepo(db).upsert(day(-3), { vo2Max: 55, sport: 'generic' });
    await vo2maxRepo(db).upsert(day(-2), { vo2Max: 49, sport: 'running' });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.vo2max).toEqual({ value: 49, sport: 'running', date: day(-2), delta30d: 2 });
  });
});

describe('getTodayState: VO₂max choices and band edges', () => {
  it('the tile uses the preferred sport, skips empty readings, and cites the 30-day reference', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-40), { vo2Max: 47, sport: 'running' });
    await vo2maxRepo(db).upsert(day(-31), { vo2Max: null, sport: 'running' });
    await vo2maxRepo(db).upsert(day(-3), { vo2Max: 55, sport: 'generic' });
    await vo2maxRepo(db).upsert(day(-2), { vo2Max: 49, sport: 'running' });
    await vo2maxRepo(db).upsert(day(-1), { vo2Max: null, sport: 'running' });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.vo2max).toEqual({ value: 49, sport: 'running', date: day(-2), delta30d: 2 });
  });

  it('a reading from a sport outside the preferred list still shows when it is the only one', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert(day(-4), { vo2Max: 44, sport: 'cycling' });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.vo2max).toEqual({ value: 44, sport: 'cycling', date: day(-4), delta30d: null });
  });

  it('two baseline readings are not a baseline: no band, and the axis is the chart data', async () => {
    const db = await createTestDb();
    await dailyMetricRepo(db).upsert(day(-2), { restingHr: 50 });
    await dailyMetricRepo(db).upsert(day(-3), { restingHr: 54 });
    await dailyMetricRepo(db).upsert(day(0), { restingHr: 60 });
    const state = await getTodayState(db, { running: false, now: NOW });
    expect(state.baselines.rhr).toBeNull();
    expect(state.rhr.band).toBeNull();
    expect(state.rhr.min).toBe(50);
    expect(state.rhr.max).toBe(60);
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

describe('getTodayState: sleepTiming tile', () => {
  /** Local wall-clock ms for the day `offset` from ASOF, read back with UTC getters. */
  const at = (offset: number, h: number, m: number) => Date.UTC(2030, 2, 10 + offset, h, m);

  it('the wake time is today’s wake, not yesterday’s', async () => {
    const db = await createTestDb();
    await sleepNightRepo(db).upsert(day(-1), { sleepEndLocalMs: at(-1, 6, 50) });
    await sleepNightRepo(db).upsert(day(0), {
      sleepEndLocalMs: SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal,
    });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.endMs).toBe(SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal);
  });

  it('exactly 4 previous nights with start times: bedtime delta is today minus usual, tone ok', async () => {
    const db = await createTestDb();
    for (let k = 1; k <= 4; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 0, 20) });
    }
    await sleepNightRepo(db).upsert(day(0), { sleepStartLocalMs: at(0, 23, 40) });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.bedtimeDeltaMin).toBe(-40);
    expect(tiles.sleepTiming.tone).toBe('ok');
  });

  it('usual bedtime is the median, not the mean: uneven previous nights give a delta of 60, not 0', async () => {
    const db = await createTestDb();
    // minutes from noon: 22:00 = 600, 02:00 = 840 → median 600, mean 660
    for (let k = 1; k <= 3; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 22, 0) });
    }
    await sleepNightRepo(db).upsert(day(-4), { sleepStartLocalMs: at(-4, 2, 0) });
    await sleepNightRepo(db).upsert(day(0), { sleepStartLocalMs: at(0, 23, 0) });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.bedtimeDeltaMin).toBe(60);
  });

  it('exactly 3 nights with start times: no usual bedtime, so no delta and a neutral tone', async () => {
    const db = await createTestDb();
    for (let k = 1; k <= 3; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 0, 20) });
    }
    await sleepNightRepo(db).upsert(day(0), { sleepStartLocalMs: at(0, 23, 40) });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.bedtimeDeltaMin).toBeNull();
    expect(tiles.sleepTiming.tone).toBe('neutral');
    expect(tiles.sleepTiming.startMs).toBe(at(0, 23, 40));
  });

  it('the delta crosses midnight: 23:59 usual and 00:00 today is +1, not +1439', async () => {
    const db = await createTestDb();
    for (let k = 1; k <= 4; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 23, 59) });
    }
    await sleepNightRepo(db).upsert(day(0), { sleepStartLocalMs: at(0, 0, 0) });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.bedtimeDeltaMin).toBe(1);
  });

  it('a BEHIND alignment with a delta sets the tone to warn', async () => {
    const db = await createTestDb();
    for (let k = 1; k <= 4; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 0, 20) });
    }
    await sleepNightRepo(db).upsert(day(0), {
      sleepStartLocalMs: at(0, 23, 40),
      alignmentStatus: 'BEHIND',
    });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming.bedtimeDeltaMin).toBe(-40);
    expect(tiles.sleepTiming.tone).toBe('warn');
  });

  it('today with no timestamps: nulls and a neutral tone, even with a usual bedtime', async () => {
    const db = await createTestDb();
    for (let k = 1; k <= 4; k++) {
      await sleepNightRepo(db).upsert(day(-k), { sleepStartLocalMs: at(-k, 0, 20) });
    }
    await sleepNightRepo(db).upsert(day(0), { sleepSeconds: 26000 });
    const { tiles } = await getTodayState(db, { running: false, now: NOW });
    expect(tiles.sleepTiming).toEqual({
      startMs: null,
      endMs: null,
      bedtimeDeltaMin: null,
      tone: 'neutral',
    });
  });

  it('empty database: the tile is all nulls and neutral', async () => {
    const state = await getTodayState(await createTestDb(), { running: false, now: NOW });
    expect(state.tiles.sleepTiming).toEqual({
      startMs: null,
      endMs: null,
      bedtimeDeltaMin: null,
      tone: 'neutral',
    });
  });
});
