import { interpolate, readiness, readinessLabel, READINESS_CONFIG } from '../readiness';
import { series } from '../testing';
import type { LoadResult } from '../types';

const ASOF = '2026-05-21';
const BASE_DAYS = [50, 50, 50, 50, 50, 50, 50];
const baselineHrv = series('2026-05-14', BASE_DAYS);
const baselineRhr = series('2026-05-14', [54, 54, 54, 54, 54, 54, 54]);

function load(ratio: number | null): LoadResult {
  return {
    acute: 0,
    chronic: 0,
    ratio,
    band: null,
    missingLoad: 0,
    evidence: [{ metric: 'acute_load', from: ASOF, to: ASOF, value: 0, unit: 'load', n: 7 }],
  };
}

const today = (hrv: number, rhr: number, sleepHours: number) => ({
  hrv: [...baselineHrv, { date: ASOF, value: hrv }],
  rhr: [...baselineRhr, { date: ASOF, value: rhr }],
  sleep: [{ date: ASOF, value: sleepHours * 3600 }],
});

describe('interpolate', () => {
  it('clamps outside the curve and interpolates inside', () => {
    expect(interpolate(-50, READINESS_CONFIG.hrvCurve)).toBe(0);
    expect(interpolate(10, READINESS_CONFIG.hrvCurve)).toBe(100);
    expect(interpolate(-15, READINESS_CONFIG.hrvCurve)).toBe(25);
  });

  it('walks past earlier segments to find the right one', () => {
    // hrvCurve: -5% sits between the [-10, 50] and [0, 100] knots.
    expect(interpolate(-5, READINESS_CONFIG.hrvCurve)).toBe(75);
    // loadCurve: 1.55 is in the last of four segments.
    expect(interpolate(1.55, READINESS_CONFIG.loadCurve)).toBeCloseTo(50, 10);
  });
});

describe('readinessLabel', () => {
  it.each([
    [100, 'ready'],
    [80, 'ready'],
    [79, 'good to train'],
    [60, 'good to train'],
    [59, 'take it easy'],
    [40, 'take it easy'],
    [39, 'rest'],
    [0, 'rest'],
  ])('score %s is %s', (score, label) => {
    expect(readinessLabel(score)).toBe(label);
  });
});

describe('readiness', () => {
  it('scores an at-baseline day as ready using the documented weights', () => {
    // HRV at baseline (100), RHR at baseline (100), sleep 7.5h (100), load 1.0 (100)
    const r = readiness({ asOf: ASOF, ...today(50, 54, 7.5), load: load(1) });
    expect(r.score).toBe(100);
    expect(r.label).toBe('ready');
    expect(r.components.map((c) => c.weight)).toEqual([0.35, 0.25, 0.25, 0.15]);
  });

  it('pins the documented HRV point: -10% gives 50', () => {
    const r = readiness({ asOf: ASOF, ...today(45, 54, 7.5), load: load(1) });
    const hrv = r.components.find((c) => c.name === 'hrv');
    expect(hrv?.subScore).toBe(50);
  });

  it('pins the RHR points: +5 bpm gives 0, +2.5 gives 50', () => {
    const at5 = readiness({ asOf: ASOF, ...today(50, 59, 7.5), load: load(1) });
    expect(at5.components.find((c) => c.name === 'rhr')?.subScore).toBe(0);
    const at2 = readiness({ asOf: ASOF, ...today(50, 56.5, 7.5), load: load(1) });
    expect(at2.components.find((c) => c.name === 'rhr')?.subScore).toBe(50);
  });

  it('pins the sleep points: 5h gives 0, 7.5h gives 100', () => {
    const short = readiness({ asOf: ASOF, ...today(50, 54, 5), load: load(1) });
    expect(short.components.find((c) => c.name === 'sleep')?.subScore).toBe(0);
  });

  it('blends Garmin sleep score with the hours score when present', () => {
    const r = readiness({
      asOf: ASOF,
      ...today(50, 54, 7.5),
      sleepScore: [{ date: ASOF, value: 50 }],
      load: load(1),
    });
    const sleep = r.components.find((c) => c.name === 'sleep');
    expect(sleep?.subScore).toBe(75);
    expect(sleep?.evidence.map((e) => e.metric)).toEqual(['sleep_hours', 'sleep_score']);
  });

  it('drops missing inputs and renormalises the weights', () => {
    const r = readiness({
      asOf: ASOF,
      hrv: [...baselineHrv, { date: ASOF, value: 50 }],
      rhr: [],
      sleep: [],
      load: load(null),
    });
    expect(r.components.map((c) => c.name)).toEqual(['hrv']);
    expect(r.components[0].weight).toBe(1);
    expect(r.score).toBeNull();
    expect(r.reason).toMatch(/Not enough data/);
  });

  it('gives a score with exactly two inputs and renormalises them', () => {
    const r = readiness({
      asOf: ASOF,
      ...today(50, 54, 7.5),
      rhr: [],
      load: load(null),
    });
    expect(r.components.map((c) => c.name)).toEqual(['hrv', 'sleep']);
    expect(r.components[0].weight).toBeCloseTo(0.35 / 0.6, 10);
    expect(r.score).toBe(100);
    expect(r.reason).toBeNull();
  });

  it('drops HRV when its baseline is 0 instead of scoring it as full readiness', () => {
    const zeroHrv = series('2026-05-14', [0, 0, 0, 0, 0, 0, 0]);
    const r = readiness({
      asOf: ASOF,
      hrv: [...zeroHrv, { date: ASOF, value: 30 }],
      // RHR +4 bpm (20), sleep 6h (40), load ratio 1.0 (100): nothing else is at 100, so the
      // score shows whether HRV was dropped or quietly counted as "at baseline".
      rhr: [...baselineRhr, { date: ASOF, value: 58 }],
      sleep: [{ date: ASOF, value: 6 * 3600 }],
      load: load(1),
    });
    expect(r.components.map((c) => c.name)).toEqual(['rhr', 'sleep', 'load']);
    expect(r.components.reduce((s, c) => s + c.weight, 0)).toBeCloseTo(1, 10);
    // (20*0.25 + 40*0.25 + 100*0.15) / 0.65. A zero baseline has no percent deviation; scoring
    // it as 100 with weight 0.35 would have given 65 and read as 'good to train'.
    expect(r.score).toBe(46);
    expect(r.label).toBe('take it easy');
  });

  it('gives no score when there is no current day', () => {
    const r = readiness({
      asOf: ASOF,
      hrv: baselineHrv,
      rhr: baselineRhr,
      sleep: [],
      load: load(1),
    });
    expect(r.score).toBeNull();
  });

  it('cites the numbers used in every component', () => {
    const r = readiness({ asOf: ASOF, ...today(45, 54, 7.5), load: load(1) });
    const hrv = r.components.find((c) => c.name === 'hrv');
    expect(hrv?.value).toBe(45);
    expect(hrv?.baseline).toBe(50);
    expect(hrv?.evidence.map((e) => e.metric)).toEqual(['hrv', 'hrv_baseline']);
  });
});
