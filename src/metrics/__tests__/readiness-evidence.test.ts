import { interpolate, readiness, READINESS_CONFIG } from '../readiness';
import { series } from '../testing';
import type { LoadResult } from '../types';

// Synthetic values. Expected numbers follow the documented curves in READINESS_CONFIG.
const ASOF = '2026-05-21';

const load = (): LoadResult => ({
  acute: 0,
  chronic: 0,
  ratio: 1,
  band: null,
  missingLoad: 0,
  evidence: [{ metric: 'acute_load', from: ASOF, to: ASOF, value: 0, unit: 'load', n: 7 }],
});

const base = {
  hrv: [...series('2026-05-14', [50, 50, 50, 50, 50, 50, 50]), { date: ASOF, value: 45 }],
  rhr: [...series('2026-05-14', [54, 54, 54, 54, 54, 54, 54]), { date: ASOF, value: 56 }],
  sleep: [{ date: ASOF, value: 6 * 3600 }],
  load: load(),
};

describe('interpolate: knots and clamps', () => {
  it('returns each knot exactly, including the first and last', () => {
    for (const [x, y] of READINESS_CONFIG.hrvCurve) {
      expect(interpolate(x, READINESS_CONFIG.hrvCurve)).toBe(y);
    }
    for (const [x, y] of READINESS_CONFIG.rhrCurve) {
      expect(interpolate(x, READINESS_CONFIG.rhrCurve)).toBe(y);
    }
  });

  it('clamps just beyond the first and last knots to their values', () => {
    expect(interpolate(-20.0001, READINESS_CONFIG.hrvCurve)).toBe(0);
    expect(interpolate(0.0001, READINESS_CONFIG.hrvCurve)).toBe(100);
    expect(interpolate(5.0001, READINESS_CONFIG.rhrCurve)).toBe(0);
  });

  it('interpolates linearly between knots', () => {
    expect(interpolate(2, READINESS_CONFIG.rhrCurve)).toBe(60);
    expect(interpolate(-15, READINESS_CONFIG.hrvCurve)).toBe(25);
  });
});

describe('readiness component values', () => {
  it('scores RHR 2 bpm above baseline at 60 on the RHR curve', () => {
    const r = readiness({ asOf: ASOF, ...base });
    expect(r.components.find((c) => c.name === 'rhr')?.subScore).toBe(60);
  });

  it('scores 6 h of sleep at 40 by hours, and blends a Garmin score of 70 to 55', () => {
    const byHours = readiness({ asOf: ASOF, ...base });
    expect(byHours.components.find((c) => c.name === 'sleep')?.subScore).toBe(40);
    const blended = readiness({
      asOf: ASOF,
      ...base,
      sleepScore: [{ date: ASOF, value: 70 }],
    });
    expect(blended.components.find((c) => c.name === 'sleep')?.subScore).toBe(55);
  });

  it('clamps a Garmin sleep score into 0 to 100 before blending', () => {
    const high = readiness({ asOf: ASOF, ...base, sleepScore: [{ date: ASOF, value: 500 }] });
    // (40 + min(100, 500)) / 2 = 70
    expect(high.components.find((c) => c.name === 'sleep')?.subScore).toBe(70);
    const low = readiness({ asOf: ASOF, ...base, sleepScore: [{ date: ASOF, value: -50 }] });
    // (40 + max(0, -50)) / 2 = 20
    expect(low.components.find((c) => c.name === 'sleep')?.subScore).toBe(20);
  });
});

describe('readiness component evidence', () => {
  it('cites the HRV day and its 7-day baseline with metric names and units', () => {
    const hrv = readiness({ asOf: ASOF, ...base }).components.find((c) => c.name === 'hrv');
    expect(hrv).toMatchObject({ name: 'hrv', value: 45, baseline: 50, weight: 0.35 });
    expect(hrv?.evidence).toEqual([
      { metric: 'hrv', from: ASOF, to: ASOF, value: 45, unit: 'ms', n: 1 },
      { metric: 'hrv_baseline', from: '2026-05-14', to: '2026-05-20', value: 50, unit: 'ms', n: 7 },
    ]);
  });

  it('cites the RHR day and its baseline in bpm', () => {
    const rhr = readiness({ asOf: ASOF, ...base }).components.find((c) => c.name === 'rhr');
    expect(rhr).toMatchObject({ name: 'rhr', value: 56, baseline: 54, weight: 0.25 });
    expect(rhr?.evidence).toEqual([
      { metric: 'rhr', from: ASOF, to: ASOF, value: 56, unit: 'bpm', n: 1 },
      {
        metric: 'rhr_baseline',
        from: '2026-05-14',
        to: '2026-05-20',
        value: 54,
        unit: 'bpm',
        n: 7,
      },
    ]);
  });

  it('cites sleep hours and, when present, the Garmin sleep score in order', () => {
    const sleep = readiness({
      asOf: ASOF,
      ...base,
      sleepScore: [{ date: ASOF, value: 70 }],
    }).components.find((c) => c.name === 'sleep');
    expect(sleep).toMatchObject({ name: 'sleep', value: 6, baseline: null, weight: 0.25 });
    expect(sleep?.evidence).toEqual([
      { metric: 'sleep_hours', from: ASOF, to: ASOF, value: 6, unit: 'h', n: 1 },
      { metric: 'sleep_score', from: ASOF, to: ASOF, value: 70, unit: 'score', n: 1 },
    ]);
  });

  it('the load component cites the acute-load evidence it was given', () => {
    const load = readiness({ asOf: ASOF, ...base }).components.find((c) => c.name === 'load');
    expect(load).toMatchObject({ name: 'load', value: 1, baseline: null, weight: 0.15 });
    expect(load?.evidence).toEqual([
      { metric: 'acute_load', from: ASOF, to: ASOF, value: 0, unit: 'load', n: 7 },
    ]);
  });
});
