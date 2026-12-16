/** @jest-environment node */
import { createTestDb } from '../../db/testing';
import { rawJsonRepo } from '../../db/repos/raw-json';
import { dailyMetricRepo, fitnessAgeRepo, sleepNightRepo } from '../../db/repos/daily-metrics';
import { activityRepo } from '../../db/repos/activity';
import { projectDays, projectFitnessAge } from '..';
import { SLEEP_PAYLOAD_GC59 } from '../sleep-payload-gc59';

// Synthetic payloads only.
const DAY = '2030-03-10';
const SRC = 'garmin';

async function seed(db: Awaited<ReturnType<typeof createTestDb>>, kind: string, payload: unknown) {
  await rawJsonRepo(db).upsert({ source: SRC, kind, date: DAY }, payload);
}

describe('projectDays', () => {
  it('backfills teLabel on a pre-existing activity row from raw_json', async () => {
    const db = await createTestDb();
    // A row written before migration 0006: no teLabel.
    await activityRepo(db).upsert('9', { date: DAY, durationS: 1800 });
    expect((await activityRepo(db).range(DAY, DAY))[0].teLabel).toBeNull();

    await seed(db, 'activities', [
      { activityId: 9, startTimeLocal: `${DAY} 07:00:00`, trainingEffectLabel: 'AEROBIC_BASE' },
    ]);
    await projectDays(db, [DAY]);

    expect((await activityRepo(db).range(DAY, DAY))[0].teLabel).toBe('AEROBIC_BASE');
  });

  it('writes typed rows from raw payloads for the given days', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', { sleepTimeSeconds: 25200, sleepScores: { overall: { value: 80 } } });
    await seed(db, 'hrv', { hrvSummary: { lastNightAvg: 48, weeklyAvg: 50 } });
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    await seed(db, 'body_battery', { charged: 70, drained: 40 });
    await seed(db, 'stress', { values: { overallStressLevel: 25 } });
    await seed(db, 'daily_summary', { totalSteps: 8000 });
    await seed(db, 'vo2max', { generic: { vo2MaxPreciseValue: 51.5, sport: 'RUNNING' } });
    await seed(db, 'activities', [
      { activityId: 9, startTimeLocal: `${DAY} 07:00:00`, duration: 1800, distance: 5000 },
    ]);

    const result = await projectDays(db, [DAY]);

    expect(result.skipped).toBe(0);
    expect(await dailyMetricRepo(db).get(DAY)).toMatchObject({
      restingHr: 52,
      hrvLastNight: 48,
      hrvWeeklyAvg: 50,
      bodyBatteryCharged: 70,
      bodyBatteryDrained: 40,
      stressOverall: 25,
      steps: 8000,
    });
    expect((await sleepNightRepo(db).get(DAY))?.score).toBe(80);
    expect(await activityRepo(db).range(DAY, DAY)).toHaveLength(1);
  });

  it('stores sleepAlignment.status on the sleep row (GC-51)', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', { sleepTimeSeconds: 25200, sleepAlignment: { status: 'ALIGNED' } });
    await projectDays(db, [DAY]);
    expect((await sleepNightRepo(db).get(DAY))?.alignmentStatus).toBe('ALIGNED');
  });

  it('stores null local times but keeps sleepSeconds for an out-of-range timestamp (GC-59)', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', {
      sleepTimeSeconds: 25200,
      sleepStartTimestampLocal: -1,
      sleepEndTimestampLocal: -1,
    });
    const result = await projectDays(db, [DAY]);
    expect(result.skipped).toBe(0);
    const row = await sleepNightRepo(db).get(DAY);
    expect(row?.sleepSeconds).toBe(25200);
    expect(row?.sleepStartLocalMs).toBeNull();
    expect(row?.sleepEndLocalMs).toBeNull();
  });

  it('projects a valid GC-59 timestamp payload into local start and end ms', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', SLEEP_PAYLOAD_GC59);
    await projectDays(db, [DAY]);
    const row = await sleepNightRepo(db).get(DAY);
    expect(row?.sleepStartLocalMs).toBe(SLEEP_PAYLOAD_GC59.sleepStartTimestampLocal);
    expect(row?.sleepEndLocalMs).toBe(SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal);
  });

  it('leaves alignmentStatus null when the payload has no sleepAlignment (GC-51)', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', { sleepTimeSeconds: 25200 });
    const result = await projectDays(db, [DAY]);
    expect(result.skipped).toBe(0);
    expect((await sleepNightRepo(db).get(DAY))?.alignmentStatus).toBeNull();
    expect((await sleepNightRepo(db).get(DAY))?.sleepSeconds).toBe(25200);
  });

  it('stores overnight body battery from both days (GC-60)', async () => {
    const db = await createTestDb();
    const start = Date.parse(`${DAY}T00:00:00Z`) - 50 * 60_000;
    const end = start + 8 * 3_600_000;
    await seed(db, 'sleep', {
      sleepTimeSeconds: 28800,
      sleepStartTimestampGMT: start,
      sleepEndTimestampGMT: end,
    });
    await seed(db, 'body_battery', { bodyBatteryValuesArray: [[end, 91]] });
    await rawJsonRepo(db).upsert(
      { source: SRC, kind: 'body_battery', date: '2030-03-09' },
      { bodyBatteryValuesArray: [[start, 7]] }
    );
    const result = await projectDays(db, [DAY]);
    expect(result.failedDays).toBe(0);
    const row = await sleepNightRepo(db).get(DAY);
    expect(row?.bodyBatteryAtSleep).toBe(7);
    expect(row?.bodyBatteryAtWake).toBe(91);
  });

  it('projects overnight battery without the previous day payload (GC-60)', async () => {
    const db = await createTestDb();
    const start = Date.parse(`${DAY}T00:00:00Z`) + 60_000;
    const end = start + 8 * 3_600_000;
    await seed(db, 'sleep', { sleepStartTimestampGMT: start, sleepEndTimestampGMT: end });
    await seed(db, 'body_battery', {
      bodyBatteryValuesArray: [
        [start, 12],
        [end, 88],
      ],
    });
    const result = await projectDays(db, [DAY]);
    expect(result.failedDays).toBe(0);
    const row = await sleepNightRepo(db).get(DAY);
    expect(row?.bodyBatteryAtSleep).toBe(12);
    expect(row?.bodyBatteryAtWake).toBe(88);
  });

  it('is idempotent: projecting twice leaves one row per entity', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    await seed(db, 'activities', [{ activityId: 9, startTimeLocal: `${DAY} 07:00:00` }]);
    await projectDays(db, [DAY]);
    await projectDays(db, [DAY]);
    expect(await activityRepo(db).range(DAY, DAY)).toHaveLength(1);
    expect((await dailyMetricRepo(db).get(DAY))?.restingHr).toBe(52);
  });

  it('skips activities without an id and counts them', async () => {
    const db = await createTestDb();
    await seed(db, 'activities', [
      { duration: 10 },
      { activityId: 1, startTimeLocal: `${DAY} 06:00:00` },
    ]);
    const result = await projectDays(db, [DAY]);
    expect(result.skipped).toBe(1);
    expect(await activityRepo(db).range(DAY, DAY)).toHaveLength(1);
  });

  it('counts a day whose value the repos reject, and still projects the other days', async () => {
    const db = await createTestDb();
    const bad = '2030-03-11';
    await rawJsonRepo(db).upsert(
      { source: SRC, kind: 'daily_summary', date: bad },
      { totalSteps: -5 }
    );
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    const result = await projectDays(db, [bad, DAY]);
    expect(result.failedDays).toBe(1);
    expect((await dailyMetricRepo(db).get(DAY))?.restingHr).toBe(52);
    expect(await dailyMetricRepo(db).get(bad)).toBeUndefined();
  });

  it('reports no failed days for clean payloads', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    expect((await projectDays(db, [DAY])).failedDays).toBe(0);
  });

  it('treats a negative stress value as no data, not as a failed day', async () => {
    const db = await createTestDb();
    await seed(db, 'stress', { values: { overallStressLevel: -1 } });
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    const result = await projectDays(db, [DAY]);
    expect(result.failedDays).toBe(0);
    expect(await dailyMetricRepo(db).get(DAY)).toMatchObject({
      restingHr: 52,
      stressOverall: null,
    });
  });

  it('writes nothing for a day with no raw rows', async () => {
    const db = await createTestDb();
    const result = await projectDays(db, [DAY]);
    expect(result).toEqual({ written: 0, skipped: 0, failedDays: 0 });
    expect(await dailyMetricRepo(db).get(DAY)).toBeUndefined();
  });

  it('keeps the raw row intact', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    await projectDays(db, [DAY]);
    expect(
      (await rawJsonRepo(db).get({ source: SRC, kind: 'resting_hr', date: DAY }))?.payload
    ).toEqual({
      restingHeartRate: 52,
    });
  });
});

describe('projectDays morning weight (GC-50)', () => {
  it('projects the earliest morning weight into daily_metric.morningWeightG', async () => {
    const db = await createTestDb();
    await seed(db, 'weight', {
      allWeightMetrics: [
        { timestampGMT: Date.UTC(2030, 2, 10, 18, 0), weight: 80500 },
        { timestampGMT: Date.UTC(2030, 2, 10, 7, 15), weight: 81200 },
      ],
    });
    await projectDays(db, [DAY]);
    expect((await dailyMetricRepo(db).get(DAY))?.morningWeightG).toBe(81200);
  });

  it('leaves morningWeightG null and does not throw when there is no weight payload', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    await expect(projectDays(db, [DAY])).resolves.toMatchObject({ failedDays: 0 });
    expect((await dailyMetricRepo(db).get(DAY))?.morningWeightG).toBeNull();
  });
});

describe('projectFitnessAge', () => {
  it('stores fitness age from the raw row and reports whether it wrote', async () => {
    const db = await createTestDb();
    expect(await projectFitnessAge(db, DAY)).toBe(false);
    await seed(db, 'fitness_age', { chronologicalAge: 40, fitnessAge: 36 });
    expect(await projectFitnessAge(db, DAY)).toBe(true);
    expect(await fitnessAgeRepo(db).get(DAY)).toMatchObject({ fitnessAge: 36 });
    expect(await sleepNightRepo(db).get(DAY)).toBeUndefined();
  });
});
