/** @jest-environment node */
import { GarminApiError, type GarminClient } from '../../garmin/client';
import { addDays, KIND_SPECS, type KindSpec, type PullContext } from '../pull';

// Synthetic data only. Local dates keep the assertions independent of the machine's timezone.
const FROM = new Date(2030, 0, 8);
const TO = new Date(2030, 0, 10);

function spec(kind: string): KindSpec {
  const found = KIND_SPECS.find((s) => s.kind === kind);
  if (!found) throw new Error(`no spec ${kind}`);
  return found;
}

function fakeClient(overrides: Partial<GarminClient> = {}): GarminClient {
  const unused = async () => {
    throw new Error('unexpected call');
  };
  return {
    hrvDay: unused,
    hrvRange: async () => ({ hrvSummaries: [] }),
    sleepRange: async () => [],
    restingHeartRate: async () => ({}) as never,
    heartRateZones: async () => [],
    weightRange: async () => ({ dailyWeightSummaries: [] }),
    bodyBatteryRange: async () => [],
    stressRange: async () => [],
    dailySummary: async () => ({}) as never,
    fitnessAge: async () => ({}) as never,
    vo2MaxRange: async () => [],
    activities: async () => [],
    ...overrides,
  };
}

function ctx(client: GarminClient) {
  const warn = jest.fn();
  const retry = jest.fn((fn: () => Promise<unknown>) => fn());
  const pullCtx: PullContext = { client, retry: retry as unknown as PullContext['retry'], warn };
  return { pullCtx, warn, retry };
}

describe('KIND_SPECS', () => {
  it('lists every kind once, in order, with latestOnly only on the two undated kinds', () => {
    expect(KIND_SPECS.map((s) => s.kind)).toEqual([
      'sleep',
      'hrv',
      'resting_hr',
      'daily_summary',
      'weight',
      'body_battery',
      'stress',
      'vo2max',
      'activities',
      'hr_zones',
      'fitness_age',
    ]);
    expect(KIND_SPECS.filter((s) => s.latestOnly).map((s) => s.kind)).toEqual([
      'hr_zones',
      'fitness_age',
    ]);
  });
});

describe('addDays', () => {
  it('moves by whole local days, across month and year boundaries', () => {
    expect(addDays(new Date(2030, 0, 8), 1)).toEqual(new Date(2030, 0, 9));
    expect(addDays(new Date(2030, 0, 31), 1)).toEqual(new Date(2030, 1, 1));
    expect(addDays(new Date(2030, 11, 31), 1)).toEqual(new Date(2031, 0, 1));
    expect(addDays(new Date(2030, 0, 10), -3)).toEqual(new Date(2030, 0, 7));
    expect(addDays(new Date(2030, 0, 10), 0)).toEqual(new Date(2030, 0, 10));
  });
});

describe('range endpoints indexed by day', () => {
  it('sleep: passes the window and keys each night by calendarDate, verbatim', async () => {
    const row = { calendarDate: '2030-01-08', sleepTimeSeconds: 100 };
    const sleepRange = jest.fn(async () => [row]);
    const { pullCtx } = ctx(fakeClient({ sleepRange: sleepRange as never }));
    const out = await spec('sleep').pull(pullCtx, FROM, TO);
    expect(sleepRange).toHaveBeenCalledWith(FROM, TO);
    expect(out).toEqual(new Map([['2030-01-08', row]]));
    expect(out.get('2030-01-08')).toBe(row);
  });

  it('sleep: drops null, missing, non-string and malformed dates', async () => {
    const sleepRange = async () =>
      [
        { calendarDate: null },
        { calendarDate: undefined },
        { calendarDate: 20300108 },
        { calendarDate: '2030-1-8' },
        { calendarDate: '2030-01-08T00:00' },
        { calendarDate: '2030-01-09' },
      ] as never[];
    const { pullCtx } = ctx(fakeClient({ sleepRange: sleepRange as never }));
    const out = await spec('sleep').pull(pullCtx, FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-09']);
  });

  it('hrv: unwraps hrvSummaries and keys by calendarDate', async () => {
    const hrvRange = jest.fn(async () => ({
      hrvSummaries: [{ calendarDate: '2030-01-09', lastNightAvg: 40 }],
    }));
    const { pullCtx } = ctx(fakeClient({ hrvRange: hrvRange as never }));
    const out = await spec('hrv').pull(pullCtx, FROM, TO);
    expect(hrvRange).toHaveBeenCalledWith(FROM, TO);
    expect(out.get('2030-01-09')).toEqual({ calendarDate: '2030-01-09', lastNightAvg: 40 });
    expect(out.size).toBe(1);
  });

  it('weight: unwraps dailyWeightSummaries and keys by summaryDate', async () => {
    const weightRange = jest.fn(async () => ({
      dailyWeightSummaries: [{ summaryDate: '2030-01-10', weight: 81200 }],
    }));
    const { pullCtx } = ctx(fakeClient({ weightRange: weightRange as never }));
    const out = await spec('weight').pull(pullCtx, FROM, TO);
    expect(weightRange).toHaveBeenCalledWith(FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-10']);
    expect(out.get('2030-01-10')).toEqual({ summaryDate: '2030-01-10', weight: 81200 });
  });

  it('body_battery: keys by date', async () => {
    const bodyBatteryRange = jest.fn(async () => [
      { date: '2030-01-08', charged: 60 },
      { date: null },
    ]);
    const { pullCtx } = ctx(fakeClient({ bodyBatteryRange: bodyBatteryRange as never }));
    const out = await spec('body_battery').pull(pullCtx, FROM, TO);
    expect(bodyBatteryRange).toHaveBeenCalledWith(FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-08']);
  });

  it('stress: keys by calendarDate', async () => {
    const stressRange = jest.fn(async () => [{ calendarDate: '2030-01-09', overall: 20 }]);
    const { pullCtx } = ctx(fakeClient({ stressRange: stressRange as never }));
    const out = await spec('stress').pull(pullCtx, FROM, TO);
    expect(stressRange).toHaveBeenCalledWith(FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-09']);
  });

  it('vo2max: keys by generic.calendarDate and ignores rows without it', async () => {
    const vo2MaxRange = jest.fn(async () => [
      { generic: { calendarDate: '2030-01-09', vo2MaxPreciseValue: 51.2 } },
      { generic: { calendarDate: null } },
    ]);
    const { pullCtx } = ctx(fakeClient({ vo2MaxRange: vo2MaxRange as never }));
    const out = await spec('vo2max').pull(pullCtx, FROM, TO);
    expect(vo2MaxRange).toHaveBeenCalledWith(FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-09']);
  });
});

describe('perDay endpoints', () => {
  it('resting_hr: fetches every day in the window, inclusive, keyed by local day, through retry', async () => {
    const restingHeartRate = jest.fn(async (d: Date) => ({ day: d.getDate() }));
    const { pullCtx, retry } = ctx(fakeClient({ restingHeartRate: restingHeartRate as never }));
    const out = await spec('resting_hr').pull(pullCtx, FROM, TO);
    expect(restingHeartRate).toHaveBeenCalledTimes(3);
    expect(restingHeartRate.mock.calls.map((c) => c[0])).toEqual([
      new Date(2030, 0, 8),
      new Date(2030, 0, 9),
      new Date(2030, 0, 10),
    ]);
    expect(retry).toHaveBeenCalledTimes(3);
    expect([...out.keys()]).toEqual(['2030-01-08', '2030-01-09', '2030-01-10']);
    expect(out.get('2030-01-09')).toEqual({ day: 9 });
  });

  it('a single-day window fetches exactly that day', async () => {
    const dailySummary = jest.fn(async () => ({ totalSteps: 1 }) as never);
    const { pullCtx } = ctx(fakeClient({ dailySummary }));
    const out = await spec('daily_summary').pull(pullCtx, FROM, FROM);
    expect(dailySummary).toHaveBeenCalledTimes(1);
    expect([...out.keys()]).toEqual(['2030-01-08']);
  });

  it('daily_summary: uses the dailySummary endpoint', async () => {
    const dailySummary = jest.fn(async () => ({ totalSteps: 7 }) as never);
    const { pullCtx } = ctx(fakeClient({ dailySummary }));
    const out = await spec('daily_summary').pull(pullCtx, FROM, TO);
    expect(dailySummary).toHaveBeenCalledTimes(3);
    expect(out.get('2030-01-10')).toEqual({ totalSteps: 7 });
  });

  it('skips a day that answers 204 and keeps the others', async () => {
    const restingHeartRate = jest.fn(async (d: Date) => {
      if (d.getDate() === 9) throw new GarminApiError(204, '/rhr');
      return { day: d.getDate() };
    });
    const { pullCtx } = ctx(fakeClient({ restingHeartRate: restingHeartRate as never }));
    const out = await spec('resting_hr').pull(pullCtx, FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-08', '2030-01-10']);
  });

  it('rethrows other API errors, including a 404 and a 500', async () => {
    for (const status of [404, 500]) {
      const restingHeartRate = jest.fn(async () => {
        throw new GarminApiError(status, '/rhr');
      });
      const { pullCtx } = ctx(fakeClient({ restingHeartRate: restingHeartRate as never }));
      await expect(spec('resting_hr').pull(pullCtx, FROM, TO)).rejects.toThrow(GarminApiError);
    }
  });

  it('rethrows a non-API error instead of treating it as an empty day', async () => {
    const boom = new Error('network down');
    const restingHeartRate = jest.fn(async () => {
      throw boom;
    });
    const { pullCtx } = ctx(fakeClient({ restingHeartRate: restingHeartRate as never }));
    await expect(spec('resting_hr').pull(pullCtx, FROM, TO)).rejects.toBe(boom);
  });
});

describe('activities', () => {
  const act = (startTimeLocal: unknown, id: number) =>
    ({ activityId: id, startTimeLocal }) as never;

  it('asks for pages of 100 from the window and stops on a short page', async () => {
    const activities = jest.fn(async (p: { start?: number }) =>
      p.start === 0
        ? Array.from({ length: 100 }, (_, i) => act('2030-01-08 07:00:00', i))
        : [act('2030-01-09 07:00:00', 999)]
    );
    const { pullCtx, warn } = ctx(fakeClient({ activities: activities as never }));
    const out = await spec('activities').pull(pullCtx, FROM, TO);
    expect(activities.mock.calls).toEqual([
      [{ start: 0, limit: 100, startDate: FROM, endDate: TO }],
      [{ start: 100, limit: 100, startDate: FROM, endDate: TO }],
    ]);
    expect(out.get('2030-01-08')).toHaveLength(100);
    expect(out.get('2030-01-09')).toEqual([act('2030-01-09 07:00:00', 999)]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('groups several activities on one local day, in arrival order', async () => {
    const a = act('2030-01-08 06:00:00', 1);
    const b = act('2030-01-08 18:30:00', 2);
    const activities = async () => [a, b];
    const { pullCtx } = ctx(fakeClient({ activities }));
    const out = await spec('activities').pull(pullCtx, FROM, TO);
    expect(out.get('2030-01-08')).toEqual([a, b]);
  });

  it('drops entries without a usable startTimeLocal', async () => {
    const activities = async () => [
      act(undefined, 1),
      act(null, 2),
      act(20300108, 3),
      act('bad', 4),
      act('2030-1-8 07:00', 5),
      act('2030-01-08 07:00', 6),
    ];
    const { pullCtx } = ctx(fakeClient({ activities }));
    const out = await spec('activities').pull(pullCtx, FROM, TO);
    expect([...out.keys()]).toEqual(['2030-01-08']);
    expect(out.get('2030-01-08')).toEqual([act('2030-01-08 07:00', 6)]);
  });

  it('warns once when the page cap is hit with a full last page, naming the cap', async () => {
    const full = () => Array.from({ length: 100 }, (_, i) => act('2030-01-08 07:00:00', i));
    const activities = jest.fn(async () => full());
    const { pullCtx, warn } = ctx(fakeClient({ activities }));
    await spec('activities').pull(pullCtx, FROM, TO);
    expect(activities).toHaveBeenCalledTimes(20);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2000 entries'));
  });

  it('wraps every page request in retry', async () => {
    const activities = async (p: { start?: number }) =>
      p.start === 0 ? Array.from({ length: 100 }, () => act('2030-01-08 07:00:00', 1)) : [];
    const { pullCtx, retry } = ctx(fakeClient({ activities }));
    await spec('activities').pull(pullCtx, FROM, TO);
    expect(retry).toHaveBeenCalledTimes(2);
  });
});

describe('latest-only kinds', () => {
  it('hr_zones: stores the zones under the window end day', async () => {
    const zones = [{ zone: 1 }];
    const heartRateZones = jest.fn(async () => zones as never);
    const { pullCtx, retry } = ctx(fakeClient({ heartRateZones }));
    const out = await spec('hr_zones').pull(pullCtx, FROM, TO);
    expect(heartRateZones).toHaveBeenCalledWith();
    expect(retry).toHaveBeenCalledTimes(1);
    expect([...out.entries()]).toEqual([['2030-01-10', zones]]);
  });

  it('fitness_age: asks for the age on the window end day and stores it under that day', async () => {
    const fitnessAge = jest.fn(async () => ({ fitnessAge: 30 }) as never);
    const { pullCtx, retry } = ctx(fakeClient({ fitnessAge }));
    const out = await spec('fitness_age').pull(pullCtx, FROM, TO);
    expect(fitnessAge).toHaveBeenCalledWith(TO);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(out.get('2030-01-10')).toEqual({ fitnessAge: 30 });
  });
});
