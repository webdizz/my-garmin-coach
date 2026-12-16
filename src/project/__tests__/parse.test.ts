import {
  num,
  parseActivity,
  parseBodyBattery,
  parseDailySummary,
  parseFitnessAge,
  parseHrv,
  parseMorningWeight,
  parseOvernightBattery,
  BATTERY_MATCH_WINDOW_MS,
  parseRestingHr,
  parseSleep,
  parseStress,
  parseVo2Max,
} from '../parse';
import { SLEEP_PAYLOAD_GC59 } from '../sleep-payload-gc59';

// Synthetic payloads only. Shapes follow docs/garmin-api.md.

describe('num', () => {
  it('keeps finite numbers and turns everything else into null, never 0', () => {
    expect(num(42)).toBe(42);
    expect(num(0)).toBe(0);
    expect(num('--')).toBeNull();
    expect(num(null)).toBeNull();
    expect(num(undefined)).toBeNull();
    expect(num(Number.NaN)).toBeNull();
    expect(num(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('parseSleep', () => {
  it('maps sleep seconds and the overall score', () => {
    expect(
      parseSleep({
        sleepTimeSeconds: 25200,
        napTimeSeconds: 0,
        deepSleepSeconds: 3600,
        lightSleepSeconds: 14400,
        remSleepSeconds: 5400,
        awakeSleepSeconds: 600,
        sleepScores: { overall: { value: 81, qualifierKey: 'GOOD' } },
      })
    ).toEqual({
      sleepSeconds: 25200,
      napSeconds: 0,
      deepSeconds: 3600,
      lightSeconds: 14400,
      remSeconds: 5400,
      awakeSeconds: 600,
      score: 81,
      alignmentStatus: null,
      sleepStartLocalMs: null,
      sleepEndLocalMs: null,
    });
  });

  it('maps sleep start and end local timestamps (GC-59)', () => {
    expect(parseSleep(SLEEP_PAYLOAD_GC59)).toMatchObject({
      sleepSeconds: SLEEP_PAYLOAD_GC59.sleepTimeSeconds,
      sleepStartLocalMs: SLEEP_PAYLOAD_GC59.sleepStartTimestampLocal,
      sleepEndLocalMs: SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal,
    });
  });

  it.each(['--', '23:40', -1, 1e300])('nulls a bad local timestamp %p (GC-59)', (bad) => {
    expect(
      parseSleep({
        ...SLEEP_PAYLOAD_GC59,
        sleepStartTimestampLocal: bad,
        sleepEndTimestampLocal: bad,
      })
    ).toMatchObject({
      sleepSeconds: SLEEP_PAYLOAD_GC59.sleepTimeSeconds,
      sleepStartLocalMs: null,
      sleepEndLocalMs: null,
    });
  });

  it('nulls a missing local timestamp key (GC-59)', () => {
    const payload: Record<string, unknown> = { ...SLEEP_PAYLOAD_GC59 };
    delete payload.sleepStartTimestampLocal;
    delete payload.sleepEndTimestampLocal;
    expect(parseSleep(payload)).toMatchObject({
      sleepSeconds: SLEEP_PAYLOAD_GC59.sleepTimeSeconds,
      sleepStartLocalMs: null,
      sleepEndLocalMs: null,
    });
  });

  it('maps sleepAlignment.status (GC-51)', () => {
    expect(
      parseSleep({ sleepTimeSeconds: 20000, sleepAlignment: { status: 'BEHIND' } })
    ).toMatchObject({ alignmentStatus: 'BEHIND' });
  });

  it('stores a missing, non-object, or empty alignment status as null', () => {
    expect(parseSleep({ sleepTimeSeconds: 20000 })).toMatchObject({ alignmentStatus: null });
    expect(parseSleep({ sleepTimeSeconds: 20000, sleepAlignment: 'ALIGNED' })).toMatchObject({
      alignmentStatus: null,
    });
    expect(parseSleep({ sleepTimeSeconds: 20000, sleepAlignment: { status: '' } })).toMatchObject({
      alignmentStatus: null,
    });
  });

  it('stores missing fields as null', () => {
    expect(parseSleep({ sleepTimeSeconds: '--' })).toMatchObject({
      sleepSeconds: null,
      score: null,
    });
  });

  it('returns null for a non-object payload', () => {
    expect(parseSleep(null)).toBeNull();
    expect(parseSleep([])).toBeNull();
  });
});

describe('parseHrv', () => {
  it('reads the nested hrvSummary', () => {
    expect(
      parseHrv({ hrvSummary: { lastNightAvg: 48, weeklyAvg: 50, status: 'BALANCED' } })
    ).toEqual({ hrvLastNight: 48, hrvWeeklyAvg: 50 });
  });

  it('accepts a flat summary (range endpoint element)', () => {
    expect(parseHrv({ lastNightAvg: 40, weeklyAvg: 44 })).toEqual({
      hrvLastNight: 40,
      hrvWeeklyAvg: 44,
    });
  });

  it('returns null when there is no summary object', () => {
    expect(parseHrv(undefined)).toBeNull();
  });
});

describe('scalar readers', () => {
  it('reads resting HR, steps and stress', () => {
    expect(parseRestingHr({ restingHeartRate: 52 })).toBe(52);
    expect(parseDailySummary({ totalSteps: 8123 })).toBe(8123);
    expect(parseStress({ values: { overallStressLevel: 27 } })).toBe(27);
  });

  it('returns null for absent or non-numeric values', () => {
    expect(parseRestingHr({ restingHeartRate: null })).toBeNull();
    expect(parseDailySummary(null)).toBeNull();
    expect(parseStress({ values: {} })).toBeNull();
  });
});

describe('parseBodyBattery', () => {
  it('maps charged and drained, and does not store high or low', () => {
    expect(parseBodyBattery({ date: '2030-01-01', charged: 70, drained: 55 })).toEqual({
      bodyBatteryCharged: 70,
      bodyBatteryDrained: 55,
    });
  });

  it('returns null for a non-object payload', () => {
    expect(parseBodyBattery('x')).toBeNull();
  });
});

describe('parseVo2Max', () => {
  it('prefers the precise value and falls back to the rounded one', () => {
    expect(
      parseVo2Max({ generic: { vo2MaxPreciseValue: 51.2, vo2MaxValue: 51, sport: 'RUNNING' } })
    ).toEqual({ vo2Max: 51.2, sport: 'RUNNING' });
    expect(parseVo2Max({ generic: { vo2MaxPreciseValue: null, vo2MaxValue: 50 } })).toEqual({
      vo2Max: 50,
      sport: null,
    });
  });

  it('returns null when there is no generic block', () => {
    expect(parseVo2Max({})).toBeNull();
  });
});

describe('parseFitnessAge', () => {
  it('maps the four age fields', () => {
    expect(
      parseFitnessAge({
        chronologicalAge: 40,
        fitnessAge: 36,
        achievableFitnessAge: 34,
        previousFitnessAge: 37,
      })
    ).toEqual({
      chronologicalAge: 40,
      fitnessAge: 36,
      achievableFitnessAge: 34,
      previousFitnessAge: 37,
    });
  });

  it('returns null for a non-object payload', () => {
    expect(parseFitnessAge(undefined)).toBeNull();
  });
});

describe('parseActivity teLabel', () => {
  it('is null when the label is missing or empty', () => {
    expect(parseActivity({ activityId: 1, trainingEffectLabel: '' })?.values.teLabel).toBeNull();
    expect(parseActivity({ activityId: 2 })?.values.teLabel).toBeNull();
  });
});

describe('parseActivity', () => {
  it('maps a run with zones and converts nothing (metres, seconds)', () => {
    const parsed = parseActivity({
      activityId: 123456789,
      startTimeLocal: '2030-01-05 07:30:00',
      activityType: { typeKey: 'running' },
      duration: 3000,
      distance: 10000,
      averageHR: 150,
      maxHR: 171,
      aerobicTrainingEffect: 3.1,
      anaerobicTrainingEffect: 0.4,
      trainingEffectLabel: 'AEROBIC_BASE',
      activityTrainingLoad: 120,
      hrTimeInZone_1: 100,
      hrTimeInZone_2: 800,
      hrTimeInZone_3: 1000,
      hrTimeInZone_4: 800,
      hrTimeInZone_5: 300,
    });
    expect(parsed).toEqual({
      garminId: '123456789',
      values: {
        date: '2030-01-05',
        startTime: '2030-01-05 07:30:00',
        typeKey: 'running',
        durationS: 3000,
        distanceM: 10000,
        avgHr: 150,
        maxHr: 171,
        teAerobic: 3.1,
        teAnaerobic: 0.4,
        teLabel: 'AEROBIC_BASE',
        trainingLoad: 120,
        avgRunCadence: null,
        hrZone1S: 100,
        hrZone2S: 800,
        hrZone3S: 1000,
        hrZone4S: 800,
        hrZone5S: 300,
      },
    });
  });

  it('keeps a strength session without distance as null, not 0', () => {
    const parsed = parseActivity({
      activityId: 7,
      startTimeLocal: '2030-01-06 18:00:00',
      duration: 2400,
      distance: '--',
      activityType: { typeKey: 'strength_training' },
    });
    expect(parsed?.values.distanceM).toBeNull();
    expect(parsed?.values.durationS).toBe(2400);
  });

  it('accepts a string id and a missing start time', () => {
    const parsed = parseActivity({ activityId: 'abc' });
    expect(parsed?.garminId).toBe('abc');
    expect(parsed?.values).toMatchObject({ date: null, startTime: null, typeKey: null });
  });

  it('rejects a payload without an id', () => {
    expect(parseActivity({ duration: 1 })).toBeNull();
    expect(parseActivity(null)).toBeNull();
  });
});

describe('boundary inputs', () => {
  it('rejects arrays and primitives as objects, even where a field is read', () => {
    expect(parseSleep([1, 2])).toBeNull();
    expect(parseSleep('text')).toBeNull();
    expect(parseSleep(0)).toBeNull();
    expect(parseVo2Max([])).toBeNull();
  });

  it('turns an empty string id or start time into null', () => {
    expect(parseActivity({ activityId: 5, startTimeLocal: '' })?.values).toMatchObject({
      startTime: null,
      date: null,
    });
    expect(
      parseActivity({ activityId: 5, activityType: { typeKey: '' } })?.values.typeKey
    ).toBeNull();
  });
});

describe('parseActivity avgRunCadence (GC-48)', () => {
  it('reads the list payload cadence in steps per minute', () => {
    expect(
      parseActivity({ activityId: 3, averageRunningCadenceInStepsPerMinute: 158.4 })?.values
        .avgRunCadence
    ).toBe(158.4);
  });
  it('is null when the field is absent', () => {
    expect(parseActivity({ activityId: 4 })?.values.avgRunCadence).toBeNull();
  });
});

describe('parseMorningWeight (GC-50)', () => {
  // Winter London is UTC+0, summer London is UTC+1 (BST). Epoch ms, synthetic.
  const winter0830 = Date.UTC(2030, 0, 15, 8, 30);
  const winter0630 = Date.UTC(2030, 0, 15, 6, 30);
  const winter1800 = Date.UTC(2030, 0, 15, 18, 0);
  const winter1200 = Date.UTC(2030, 0, 15, 12, 0);

  it('returns the weight of a single reading at 08:30 London', () => {
    expect(
      parseMorningWeight({ allWeightMetrics: [{ timestampGMT: winter0830, weight: 81200 }] })
    ).toBe(81200);
  });

  it('picks the earliest morning reading when there are several', () => {
    expect(
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: winter1800, weight: 80500 },
          { timestampGMT: winter0630, weight: 81000 },
        ],
      })
    ).toBe(81000);
  });

  it('picks the earliest of two morning readings even when it is listed last', () => {
    expect(
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: winter0830, weight: 81200 },
          { timestampGMT: winter0630, weight: 81000 },
        ],
      })
    ).toBe(81000);
  });

  it('returns null when the only reading is at or after 12:00 London', () => {
    expect(
      parseMorningWeight({ allWeightMetrics: [{ timestampGMT: winter1200, weight: 81000 }] })
    ).toBeNull();
  });

  it('returns null for an empty array, a missing array, and non-object payloads', () => {
    expect(parseMorningWeight({ allWeightMetrics: [] })).toBeNull();
    expect(parseMorningWeight({})).toBeNull();
    expect(parseMorningWeight(null)).toBeNull();
    expect(parseMorningWeight([])).toBeNull();
  });

  it('uses London local hour in summer (BST), not UTC', () => {
    const julyLate = Date.UTC(2030, 6, 1, 11, 30); // 12:30 BST
    const julyMorning = Date.UTC(2030, 6, 1, 10, 30); // 11:30 BST
    expect(
      parseMorningWeight({ allWeightMetrics: [{ timestampGMT: julyLate, weight: 80000 }] })
    ).toBeNull();
    expect(
      parseMorningWeight({ allWeightMetrics: [{ timestampGMT: julyMorning, weight: 80000 }] })
    ).toBe(80000);
  });

  it('drops a finite timestamp outside the JS Date range without throwing', () => {
    expect(() =>
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: 1e17, weight: 80000 },
          { timestampGMT: winter0830, weight: 81200 },
        ],
      })
    ).not.toThrow();
    expect(
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: 1e17, weight: 80000 },
          { timestampGMT: winter0830, weight: 81200 },
        ],
      })
    ).toBe(81200);
  });

  it('returns null when the only reading has an out-of-range timestamp', () => {
    expect(
      parseMorningWeight({ allWeightMetrics: [{ timestampGMT: 1e17, weight: 80000 }] })
    ).toBeNull();
  });

  it('skips readings with a non-finite or non-positive weight or a bad timestamp', () => {
    expect(
      parseMorningWeight({
        allWeightMetrics: [
          { timestampGMT: winter0630, weight: '--' },
          { timestampGMT: winter0630 - 3_600_000, weight: 0 },
          { timestampGMT: 'nope', weight: 79000 },
          { timestampGMT: winter0830, weight: 81200 },
        ],
      })
    ).toBe(81200);
  });
});

describe('parseOvernightBattery (GC-60)', () => {
  const START = 1_900_000_000_000;
  const END = START + 8 * 3_600_000;
  const sleep = { sleepStartTimestampGMT: START, sleepEndTimestampGMT: END };
  const bb = (...pairs: unknown[]) => ({ bodyBatteryValuesArray: pairs });
  const MIN = 60_000;

  it('takes the wake level nearest sleep end from the day payload', () => {
    const r = parseOvernightBattery(sleep, bb([END - 20 * MIN, 80], [END + 5 * MIN, 90]), null);
    expect(r?.bodyBatteryAtWake).toBe(90);
  });

  it('finds the sleep-start level in the previous day payload', () => {
    const r = parseOvernightBattery(sleep, bb([END, 95]), bb([START, 7]));
    expect(r).toEqual({ bodyBatteryAtSleep: 7, bodyBatteryAtWake: 95 });
  });

  it('nearest reading wins for sleep start across both days', () => {
    const r = parseOvernightBattery(sleep, bb([START + 10 * MIN, 12]), bb([START - 30 * MIN, 5]));
    expect(r?.bodyBatteryAtSleep).toBe(12);
  });

  it('skips negative sentinel and over-100 levels', () => {
    const r = parseOvernightBattery(
      sleep,
      bb([END, -1], [END + 10 * MIN, 101], [END + 20 * MIN, 90]),
      bb([START, -1])
    );
    expect(r).toEqual({ bodyBatteryAtSleep: null, bodyBatteryAtWake: 90 });
  });

  it('a tie goes to the earlier reading', () => {
    const r = parseOvernightBattery(sleep, bb([START + 10 * MIN, 12]), bb([START - 10 * MIN, 5]));
    expect(r?.bodyBatteryAtSleep).toBe(5);
  });

  it('matches exactly 90 minutes away but not 90 minutes + 1 ms', () => {
    expect(BATTERY_MATCH_WINDOW_MS).toBe(5_400_000);
    const at = parseOvernightBattery(sleep, bb([END + BATTERY_MATCH_WINDOW_MS, 60]), null);
    expect(at?.bodyBatteryAtWake).toBe(60);
    const over = parseOvernightBattery(sleep, bb([END + BATTERY_MATCH_WINDOW_MS + 1, 60]), null);
    expect(over?.bodyBatteryAtWake).toBeNull();
  });

  it('skips null and "--" levels', () => {
    const r = parseOvernightBattery(
      sleep,
      bb([END, null], [END + MIN, '--'], [END + 30 * MIN, 70]),
      null
    );
    expect(r?.bodyBatteryAtWake).toBe(70);
  });

  it('gives null levels when battery payloads are missing', () => {
    expect(parseOvernightBattery(sleep, undefined, undefined)).toEqual({
      bodyBatteryAtSleep: null,
      bodyBatteryAtWake: null,
    });
  });

  it('returns null when sleep has no GMT timestamps', () => {
    expect(parseOvernightBattery({ sleepTimeSeconds: 1 }, bb([END, 9]), null)).toBeNull();
    expect(parseOvernightBattery(null, null, null)).toBeNull();
  });
});
