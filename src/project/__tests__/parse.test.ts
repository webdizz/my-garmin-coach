import {
  num,
  parseActivity,
  parseBodyBattery,
  parseDailySummary,
  parseFitnessAge,
  parseHrv,
  parseRestingHr,
  parseSleep,
  parseStress,
  parseVo2Max,
} from '../parse';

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
