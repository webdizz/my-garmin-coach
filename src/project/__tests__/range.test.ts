/** @jest-environment node */
import { createTestDb } from '../../db/testing';
import { rawJsonRepo } from '../../db/repos/raw-json';
import { dailyMetricRepo } from '../../db/repos/daily-metrics';
import { DayInputError } from '../../db/repos/day';
import { dayRange, projectRange } from '..';

// Synthetic dates and payloads only.
describe('dayRange', () => {
  it('lists both ends inclusively, oldest first, across a month boundary', () => {
    expect(dayRange('2030-02-27', '2030-03-02')).toEqual([
      '2030-02-27',
      '2030-02-28',
      '2030-03-01',
      '2030-03-02',
    ]);
  });

  it('returns one day when from equals to', () => {
    expect(dayRange('2030-03-10', '2030-03-10')).toEqual(['2030-03-10']);
  });

  it('rejects a reversed range and malformed days', () => {
    expect(() => dayRange('2030-03-10', '2030-03-01')).toThrow(DayInputError);
    expect(() => dayRange('2030-02-30', '2030-03-01')).toThrow(DayInputError);
  });
});

describe('projectRange', () => {
  it('projects each day in the range and is idempotent', async () => {
    const db = await createTestDb();
    await rawJsonRepo(db).upsert(
      { source: 'garmin', kind: 'resting_hr', date: '2030-03-02' },
      { restingHeartRate: 53 }
    );
    const first = await projectRange(db, '2030-03-01', '2030-03-03');
    const second = await projectRange(db, '2030-03-01', '2030-03-03');
    expect(first.failedDays).toBe(0);
    expect(second.written).toBe(first.written);
    expect(await dailyMetricRepo(db).get('2030-03-02')).toMatchObject({ restingHr: 53 });
    expect(await dailyMetricRepo(db).get('2030-03-01')).toBeUndefined();
  });
});
