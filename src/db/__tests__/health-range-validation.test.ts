/** @jest-environment node */
import { createTestDb } from '../testing';
import { activityRepo } from '../repos/activity';
import {
  dailyMetricRepo,
  sleepNightRepo,
  vo2maxRepo,
  fitnessAgeRepo,
} from '../repos/daily-metrics';
import { seriesRepo } from '../repos/series';

// Synthetic data only. Dates are in 2030.

describe('activityRepo validation and range bounds', () => {
  it('rejects a negative numeric column and names it', async () => {
    const repo = activityRepo(await createTestDb());
    await expect(repo.upsert('act-neg', { durationS: -1 })).rejects.toThrow(
      'durationS must be a non-negative number'
    );
  });

  it('rejects a missing or non-string Garmin id with a RangeError', async () => {
    const repo = activityRepo(await createTestDb());
    await expect(repo.upsert(42 as never, {})).rejects.toThrow(RangeError);
    await expect(repo.upsert('', {})).rejects.toThrow('garminId is required');
  });

  it('names the from and to fields for an invalid range', async () => {
    const repo = activityRepo(await createTestDb());
    expect(() => repo.range('bad', '2030-03-10')).toThrow('from must be YYYY-MM-DD');
    expect(() => repo.range('2030-03-01', 'bad')).toThrow('to must be YYYY-MM-DD');
  });
});

describe('dailyMetricRepo and sleepNightRepo range field names', () => {
  it('names the from and to fields for an invalid daily-metric range', async () => {
    const repo = dailyMetricRepo(await createTestDb());
    expect(() => repo.range('bad', '2030-03-10')).toThrow('from must be YYYY-MM-DD');
    expect(() => repo.range('2030-03-01', 'bad')).toThrow('to must be YYYY-MM-DD');
  });

  it('names the from and to fields for an invalid sleep range', async () => {
    const repo = sleepNightRepo(await createTestDb());
    expect(() => repo.range('bad', '2030-03-10')).toThrow('from must be YYYY-MM-DD');
    expect(() => repo.range('2030-03-01', 'bad')).toThrow('to must be YYYY-MM-DD');
  });
});

describe('vo2maxRepo and fitnessAgeRepo numeric checks', () => {
  it('rejects a negative VO2max and names the column', async () => {
    const repo = vo2maxRepo(await createTestDb());
    await expect(repo.upsert('2030-03-05', { vo2Max: -2 })).rejects.toThrow(
      'vo2Max must be a non-negative number'
    );
  });

  it('accepts a text sport alongside numeric columns (text is not number-checked)', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert('2030-03-05', { vo2Max: 51, sport: 'running' });
    expect(await vo2maxRepo(db).range('2030-03-05', '2030-03-05')).toEqual([
      expect.objectContaining({ date: '2030-03-05', vo2Max: 51, sport: 'running' }),
    ]);
  });

  it('rejects a negative fitness age and names the column', async () => {
    const repo = fitnessAgeRepo(await createTestDb());
    await expect(repo.upsert('2030-03-05', { fitnessAge: -0.5 })).rejects.toThrow(
      'fitnessAge must be a non-negative number'
    );
  });

  it('names the from and to fields for an invalid VO2max range', async () => {
    const repo = vo2maxRepo(await createTestDb());
    expect(() => repo.range('bad', '2030-03-10')).toThrow('from must be YYYY-MM-DD');
    expect(() => repo.range('2030-03-01', 'bad')).toThrow('to must be YYYY-MM-DD');
  });
});

describe('seriesRepo range field names and caps', () => {
  it('names the from and to fields for each series read', async () => {
    const series = seriesRepo(await createTestDb());
    await expect(series.hrv('bad', '2030-03-10', 'day')).rejects.toThrow('from must be YYYY-MM-DD');
    await expect(series.hrv('2030-03-01', 'bad', 'day')).rejects.toThrow('to must be YYYY-MM-DD');
    await expect(series.restingHr('bad', '2030-03-10', 'day')).rejects.toThrow(
      'from must be YYYY-MM-DD'
    );
    await expect(series.restingHr('2030-03-01', 'bad', 'day')).rejects.toThrow(
      'to must be YYYY-MM-DD'
    );
    await expect(series.vo2max('bad', '2030-03-10', 'day')).rejects.toThrow(
      'from must be YYYY-MM-DD'
    );
    await expect(series.vo2max('2030-03-01', 'bad', 'day')).rejects.toThrow(
      'to must be YYYY-MM-DD'
    );
    await expect(series.vo2maxBySport('bad', '2030-03-10', 'day')).rejects.toThrow(
      'from must be YYYY-MM-DD'
    );
    await expect(series.vo2maxBySport('2030-03-01', 'bad', 'day')).rejects.toThrow(
      'to must be YYYY-MM-DD'
    );
    await expect(series.trainingLoad('bad', '2030-03-10', 'day')).rejects.toThrow(
      'from must be YYYY-MM-DD'
    );
    await expect(series.trainingLoad('2030-03-01', 'bad', 'day')).rejects.toThrow(
      'to must be YYYY-MM-DD'
    );
  });

  it('names the 90 day cap in the training load error', async () => {
    const series = seriesRepo(await createTestDb());
    await expect(series.trainingLoad('2030-01-01', '2030-04-01', 'week')).rejects.toThrow(
      'training load range is capped at 90 days'
    );
  });

  it('does not count a null-sport VO2max reading when no preferred sport is present', async () => {
    const db = await createTestDb();
    await vo2maxRepo(db).upsert('2030-03-05', { vo2Max: 60 });
    expect(await seriesRepo(db).vo2max('2030-03-04', '2030-03-10', 'week')).toEqual([
      { date: '2030-03-04', value: null },
    ]);
  });
});
