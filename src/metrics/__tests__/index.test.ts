import { computeMetrics } from '..';
import { series } from '../testing';

describe('computeMetrics', () => {
  it('returns baselines, load, readiness and signals in one call', () => {
    const r = computeMetrics({
      asOf: '2026-05-21',
      hrv: series('2026-05-14', [50, 50, 50, 50, 50, 50, 50, 50]),
      rhr: series('2026-05-14', [54, 54, 54, 54, 54, 54, 54, 54]),
      sleep: series('2026-05-14', [27000, 27000, 27000, 27000, 27000, 27000, 27000, 27000]),
      activities: [{ date: '2026-05-20', load: 10 }],
    });
    expect(r.baselines.hrv?.value).toBe(50);
    expect(r.baselines.rhr?.value).toBe(54);
    expect(r.load.ratio).toBeNull();
    expect(r.readiness.score).not.toBeNull();
    expect(r.signals).toEqual([]);
  });

  it('is deterministic for the same inputs and asOf', () => {
    const input = {
      asOf: '2026-05-21',
      hrv: series('2026-05-14', [50, 50, 50, 50, 50, 50, 50, 40]),
      rhr: series('2026-05-14', [54, 54, 54, 54, 54, 54, 54, 54]),
      sleep: [],
      activities: [],
    };
    expect(computeMetrics(input)).toEqual(computeMetrics(input));
  });
});
