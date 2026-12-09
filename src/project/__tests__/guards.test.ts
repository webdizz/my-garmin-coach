/** @jest-environment node */
// Synthetic payloads only.
import { createTestDb } from '../../db/testing';
import { rawJsonRepo } from '../../db/repos/raw-json';
import { dailyMetricRepo, sleepNightRepo, vo2maxRepo } from '../../db/repos/daily-metrics';
import { activityRepo } from '../../db/repos/activity';
import { DayInputError } from '../../db/repos/day';
import { parseDailySummary, parseMorningWeight, parseStress } from '../parse';
import { dayRange, projectDays } from '..';

const DAY = '2030-03-10';
const SRC = 'garmin';
type Db = Awaited<ReturnType<typeof createTestDb>>;

async function seed(db: Db, kind: string, payload: unknown, day = DAY) {
  await rawJsonRepo(db).upsert({ source: SRC, kind, date: day }, payload);
}

describe('projectDays: what gets counted as written', () => {
  it.each([
    ['sleep', 'sleep', { sleepTimeSeconds: 25200, sleepScores: { overall: { value: 80 } } }],
    ['daily metrics', 'resting_hr', { restingHeartRate: 52 }],
    ['vo2max', 'vo2max', { generic: { vo2MaxPreciseValue: 51.5, sport: 'RUNNING' } }],
  ])('a day with only %s counts one write', async (_label, kind, payload) => {
    const db = await createTestDb();
    await seed(db, kind, payload);
    expect((await projectDays(db, [DAY])).written).toBe(1);
  });

  it('a sleep or vo2max payload of the wrong shape writes nothing and counts nothing', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', 'not an object');
    await seed(db, 'vo2max', ['not', 'an', 'object']);
    expect((await projectDays(db, [DAY])).written).toBe(0);
    expect(await sleepNightRepo(db).get(DAY)).toBeUndefined();
    expect(await vo2maxRepo(db).range(DAY, DAY)).toEqual([]);
  });

  it('counts each activity written, and skipped ones separately', async () => {
    const db = await createTestDb();
    await seed(db, 'activities', [
      { activityId: 1, startTimeLocal: `${DAY} 06:00:00` },
      { duration: 10 },
      { activityId: 2, startTimeLocal: `${DAY} 18:00:00` },
    ]);
    const result = await projectDays(db, [DAY]);
    expect(result).toEqual({ written: 2, skipped: 1, failedDays: 0 });
    expect(await activityRepo(db).range(DAY, DAY)).toHaveLength(2);
  });

  it('a full day counts every typed write once: sleep, daily metrics, vo2max and each activity', async () => {
    const db = await createTestDb();
    await seed(db, 'sleep', { sleepTimeSeconds: 25200, sleepScores: { overall: { value: 80 } } });
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    await seed(db, 'vo2max', { generic: { vo2MaxPreciseValue: 51.5, sport: 'RUNNING' } });
    await seed(db, 'activities', [{ activityId: 9, startTimeLocal: `${DAY} 07:00:00` }]);
    expect(await projectDays(db, [DAY])).toEqual({ written: 4, skipped: 0, failedDays: 0 });
  });

  it('projects each distinct day once even when the list repeats it', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 52 });
    expect((await projectDays(db, [DAY, DAY])).written).toBe(1);
  });

  it('a repository refusal of a value is a failed day, not an infrastructure error', async () => {
    const db = await createTestDb();
    await seed(db, 'daily_summary', { totalSteps: -5 });
    const result = await projectDays(db, [DAY]);
    expect(result).toEqual({ written: 0, skipped: 0, failedDays: 1 });
  });

});

describe('dayRange messages', () => {
  it('names a reversed range in the error text', () => {
    expect(() => dayRange('2030-03-10', '2030-03-09')).toThrow(
      new DayInputError('to is before from')
    );
  });

  it('spans day boundaries inclusively, across a month end', () => {
    expect(dayRange('2030-03-30', '2030-04-01')).toEqual([
      '2030-03-30',
      '2030-03-31',
      '2030-04-01',
    ]);
  });
});

describe('parse guards', () => {
  it('a summary given as an array (not an object) yields no steps', () => {
    expect(parseDailySummary(Object.assign([], { totalSteps: 5 }))).toBeNull();
  });

  it('stress 0 is a real reading; negative stress is no data', () => {
    expect(parseStress({ values: { overallStressLevel: 0 } })).toBe(0);
    expect(parseStress({ values: { overallStressLevel: -2 } })).toBeNull();
  });

  it('evening-only weigh-ins are not a morning weight', () => {
    expect(
      parseMorningWeight({
        allWeightMetrics: [{ timestampGMT: Date.UTC(2030, 0, 15, 18, 0), weight: 80500 }],
      })
    ).toBeNull();
  });

  it('with two morning weigh-ins at the same instant, the first listed wins', () => {
    const at = Date.UTC(2030, 0, 15, 7, 0);
    expect(
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: at, weight: 81000 },
          { timestampGMT: at, weight: 81400 },
        ],
      })
    ).toBe(81000);
  });

  it('daily metrics storage is keyed by the day it was given', async () => {
    const db = await createTestDb();
    await seed(db, 'resting_hr', { restingHeartRate: 49 }, '2030-03-11');
    await projectDays(db, ['2030-03-11']);
    expect((await dailyMetricRepo(db).get('2030-03-11'))?.restingHr).toBe(49);
    expect(await dailyMetricRepo(db).get(DAY)).toBeUndefined();
  });
});
