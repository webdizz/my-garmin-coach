/** @jest-environment node */
// Synthetic values only.
import { createTestDb } from '../../db/testing';
import { activityRepo } from '../../db/repos/activity';
import { dailyMetricRepo } from '../../db/repos/daily-metrics';
import { baseline, trend } from '../baselines';
import { addDays } from '../dates';
import { loadMetricInputs } from '../load-inputs';
import { trainingLoad } from '../load';
import { series } from '../testing';
import type { ActivityLoad } from '../types';

const ASOF = '2026-05-21';

describe('baseline sample floor', () => {
  it('an explicit minSamples of 0 still returns null with no readings', () => {
    expect(baseline([], ASOF, { minSamples: 0 })).toBeNull();
  });
});

describe('trend fit', () => {
  it('needs three samples and accepts exactly three', () => {
    const three = series('2026-05-19', [1, 2, 3]);
    expect(trend(three, ASOF, 7, 0.1)).toMatchObject({ n: 3 });
    expect(trend(series('2026-05-20', [1, 2]), ASOF, 7, 0.1)).toBeNull();
  });

  it('recovers the exact slope of a straight line', () => {
    const t = trend(series('2026-05-15', [1, 3, 5, 7, 9, 11, 13]), ASOF, 7, 0.1);
    expect(t?.slope).toBeCloseTo(2, 10);
    expect(t?.direction).toBe('up');
    expect(t?.n).toBe(7);
  });

  it('a slope exactly at the flat threshold is not flat', () => {
    const t = trend(series('2026-05-15', [1, 3, 5, 7, 9, 11, 13]), ASOF, 7, 2);
    expect(t?.direction).toBe('up');
  });

  it('a falling line is down, and a zero slope with no flat band is not up', () => {
    expect(trend(series('2026-05-15', [13, 11, 9, 7, 5, 3, 1]), ASOF, 7, 0.1)?.direction).toBe(
      'down'
    );
    const flat = trend(series('2026-05-15', [5, 5, 5, 5, 5, 5, 5]), ASOF, 7, 0);
    expect(flat?.direction).not.toBe('up');
  });
});

describe('training load evidence', () => {
  const daily = (days: number, load: number): ActivityLoad[] =>
    Array.from({ length: days }, (_, i) => ({ date: addDays(ASOF, -i), load }));

  it('cites the 7-day acute window and the full 28-day chronic window with its history', () => {
    const r = trainingLoad(daily(28, 10), ASOF);
    expect(r.evidence).toEqual([
      { metric: 'acute_load', from: '2026-05-15', to: ASOF, value: 70, unit: 'load', n: 7 },
      {
        metric: 'chronic_load',
        from: '2026-04-24',
        to: ASOF,
        value: 70,
        unit: 'load/week',
        n: 28,
      },
    ]);
    expect(r.ratio).toBeCloseTo(1, 10);
  });

  it('chronic evidence starts at the first day of a 14-day history', () => {
    const r = trainingLoad(daily(14, 10), ASOF);
    expect(r.evidence[1]).toMatchObject({ from: '2026-05-08', n: 14, value: 70 });
  });

  it('with no activity the chronic load is 0, not NaN, and the window still starts today', () => {
    const r = trainingLoad([], ASOF);
    expect(r.chronic).toBe(0);
    expect(r.ratio).toBeNull();
    expect(r.evidence[1]).toMatchObject({ from: ASOF, n: 0, value: 0 });
  });
});

describe('loadMetricInputs window', () => {
  it('loads 35 days ending on asOf, from asOf minus 34', async () => {
    const db = await createTestDb();
    await dailyMetricRepo(db).upsert(addDays(ASOF, -34), { restingHr: 50 });
    await dailyMetricRepo(db).upsert(addDays(ASOF, -35), { restingHr: 51 });
    await dailyMetricRepo(db).upsert(ASOF, { restingHr: 52 });
    const { metricRows, input } = await loadMetricInputs(db, ASOF);
    expect(metricRows.map((r) => r.date)).toEqual([addDays(ASOF, -34), ASOF]);
    expect(input.asOf).toBe(ASOF);
    expect(input.rhr.map((p) => p.date)).toEqual([addDays(ASOF, -34), ASOF]);
  });

  it('includes an activity on the first day of the window and excludes the day before', async () => {
    const db = await createTestDb();
    await activityRepo(db).upsert('first', { date: addDays(ASOF, -34), trainingLoad: 30 });
    await activityRepo(db).upsert('before', { date: addDays(ASOF, -35), trainingLoad: 99 });
    const { input, activityRows } = await loadMetricInputs(db, ASOF);
    expect(activityRows.map((a) => a.date)).toEqual([addDays(ASOF, -34)]);
    expect(input.activities).toEqual([{ date: addDays(ASOF, -34), load: 30 }]);
  });
});
