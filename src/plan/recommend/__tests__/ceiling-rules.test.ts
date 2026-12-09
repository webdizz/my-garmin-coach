import { ceilingFor, type CeilingInput, type RecentSession } from '../ceiling';
import type { DailyPoint } from '@/metrics/types';
import type { LoadResult, ReadinessComponent, ReadinessResult, Signal } from '@/metrics/types';

// Synthetic inputs only. Pins the exact causes and evidence each ceiling rule writes.
const ASOF = '2030-03-10';
const ready = (label: 'ready' | 'good to train' | 'take it easy' | 'rest'): ReadinessResult => ({
  score: 80,
  label,
  components: [],
  reason: null,
});
const component = (name: ReadinessComponent['name']): ReadinessComponent => ({
  name,
  value: 1,
  baseline: null,
  subScore: 50,
  weight: 0.5,
  evidence: [],
});
const load = (band: LoadResult['band']): LoadResult => ({
  acute: 0,
  chronic: 0,
  ratio: 1,
  band,
  missingLoad: 0,
  evidence: [{ metric: 'acwr', from: ASOF, to: ASOF, value: 1.2, unit: 'ratio', n: 28 }],
});
const signal = (severity: Signal['severity']): Signal => ({
  kind: 'rhr_up',
  severity,
  value: 1,
  baseline: 0,
  evidence: [{ metric: 'rhr', from: ASOF, to: ASOF, value: 55, unit: 'bpm', n: 3 }],
  note: 'n',
});
const base = (over: Partial<CeilingInput> = {}): CeilingInput => ({
  asOf: ASOF,
  readiness: ready('ready'),
  signals: [],
  load: load('optimal'),
  recent: [],
  medianEasyDurationS: null,
  ...over,
});
const hardOn = (date: string): RecentSession => ({ date, intensity: 'hard' });
const runOn = (date: string, cadence: number): RecentSession => ({
  date,
  intensity: 'easy',
  kind: 'run',
  cadence,
});

describe('readiness rule', () => {
  it('adds no cause and no reason text for a ready athlete', () => {
    const c = ceilingFor(base({ readiness: ready('ready') }));
    expect(c.causes).toEqual([]);
    expect(c.reasons).toEqual([
      { metric: 'readiness_score', from: ASOF, to: ASOF, value: 80, unit: 'score', n: 1 },
    ]);
  });

  it('names the readiness cause for take it easy and rest', () => {
    expect(ceilingFor(base({ readiness: ready('take it easy') })).causes).toEqual([
      'readiness take it easy',
    ]);
    expect(ceilingFor(base({ readiness: ready('rest') })).causes).toEqual(['readiness rest']);
  });

  it('counts components in the reason when readiness has no score', () => {
    const components = [component('hrv'), component('sleep')];
    const c = ceilingFor(
      base({ readiness: { score: null, label: null, components, reason: 'missing' } })
    );
    expect(c.reasons).toEqual([
      { metric: 'readiness_components', from: ASOF, to: ASOF, value: 2, unit: 'components', n: 2 },
    ]);
    expect(c.causes).toEqual(['not enough data for readiness']);
  });
});

describe('watch signal step-down', () => {
  it('leaves a rest ceiling at rest when a watch signal is active', () => {
    const c = ceilingFor(base({ readiness: ready('rest'), signals: [signal('watch')] }));
    expect(c.max).toBe('rest');
    expect(c.causes).toEqual(['readiness rest']);
  });

  it('adds the watch cause only when the ceiling actually steps down', () => {
    expect(ceilingFor(base({ signals: [signal('watch')] })).causes).toEqual([
      'health watch signal',
    ]);
    expect(
      ceilingFor(base({ readiness: ready('take it easy'), signals: [signal('watch')] })).causes
    ).toEqual(['readiness take it easy']);
  });

  it('adds the signal evidence for alert and watch signals', () => {
    const alert = ceilingFor(base({ signals: [signal('alert')] }));
    expect(alert.reasons).toContainEqual(
      expect.objectContaining({ metric: 'rhr', value: 55, unit: 'bpm' })
    );
    const watch = ceilingFor(base({ signals: [signal('watch')] }));
    expect(watch.reasons).toContainEqual(
      expect.objectContaining({ metric: 'rhr', value: 55, unit: 'bpm' })
    );
  });
});

describe('training load rule', () => {
  it('names the cause and adds the ACWR evidence for very_high and high', () => {
    const veryHigh = ceilingFor(base({ load: load('very_high') }));
    expect(veryHigh.causes).toEqual(['training load very high']);
    expect(veryHigh.reasons).toContainEqual(expect.objectContaining({ metric: 'acwr' }));
    const high = ceilingFor(base({ load: load('high') }));
    expect(high.causes).toEqual(['training load high']);
    expect(high.reasons).toContainEqual(expect.objectContaining({ metric: 'acwr' }));
  });
});

describe('recent hard session rule', () => {
  it('reports the most recent hard session even when it comes last in the list', () => {
    const c = ceilingFor(base({ recent: [hardOn('2030-03-08'), hardOn('2030-03-09')] }));
    expect(c.reasons).toContainEqual({
      metric: 'days_since_hard_session',
      from: '2030-03-09',
      to: ASOF,
      value: 1,
      unit: 'days',
      n: 2,
    });
  });

  it('reports the most recent hard session when it comes first in the list', () => {
    const c = ceilingFor(base({ recent: [hardOn('2030-03-09'), hardOn('2030-03-08')] }));
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'days_since_hard_session', from: '2030-03-09', value: 1 })
    );
  });
});

describe('impact streak', () => {
  it('flushes when three impact runs end yesterday with none today', () => {
    const c = ceilingFor(
      base({
        recent: [runOn('2030-03-09', 160), runOn('2030-03-08', 160), runOn('2030-03-07', 160)],
      })
    );
    expect(c.max).toBe('easy');
    expect(c.impactFlush).toBe(true);
    expect(c.causes).toContain('3 consecutive impact days');
  });

  it('does not flush when the run three days back is not an impact run', () => {
    const c = ceilingFor(
      base({
        recent: [runOn('2030-03-09', 160), runOn('2030-03-08', 160), runOn('2030-03-07', 100)],
      })
    );
    expect(c.impactFlush).toBe(false);
  });
});

describe('easy duration cap', () => {
  it('gives rest a default duration cap, as it does for easy', () => {
    const c = ceilingFor(base({ readiness: ready('rest'), medianEasyDurationS: 1800 }));
    expect(c.maxDurationS).toBe(1800);
    expect(ceilingFor(base({ readiness: ready('rest') })).maxDurationS).toBe(45 * 60);
  });
});

describe('impact day yesterday evidence', () => {
  it('reports the cadence with its unit and the day it was measured', () => {
    const c = ceilingFor(base({ recent: [runOn('2030-03-09', 150)] }));
    expect(c.reasons).toContainEqual({
      metric: 'impact_cadence',
      from: '2030-03-09',
      to: '2030-03-09',
      value: 150,
      unit: 'spm',
      n: 1,
    });
  });
});

describe('weight spike window', () => {
  const weight = (date: string, value: number | null): DailyPoint => ({ date, value });

  it('counts a reading on the first day of the window', () => {
    const c = ceilingFor(
      base({
        morningWeights: [
          weight(ASOF, 80000),
          weight('2030-03-03', 70000),
          weight('2030-03-05', 80000),
          weight('2030-03-06', 80000),
        ],
      })
    );
    expect(c.causes).toContain('weight spike vs 7-day minimum');
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'weight_7d_min', from: '2030-03-03', value: 70 })
    );
  });

  it('ignores null readings in the window and counts the rest', () => {
    const c = ceilingFor(
      base({
        morningWeights: [
          weight(ASOF, 80000),
          weight('2030-03-04', null),
          weight('2030-03-05', 79500),
          weight('2030-03-06', 79000),
          weight('2030-03-07', 79800),
        ],
      })
    );
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'weight_7d_min', value: 79, n: 3 })
    );
  });

  it('fires with exactly the minimum number of prior readings', () => {
    const c = ceilingFor(
      base({
        morningWeights: [
          weight(ASOF, 80900),
          weight('2030-03-05', 80000),
          weight('2030-03-06', 80000),
          weight('2030-03-07', 80000),
        ],
      })
    );
    expect(c.max).toBe('easy');
  });
});

describe('ceilingFor sleep gate', () => {
  const night = (sleepSeconds: number | null, alignmentStatus: string | null = 'ALIGNED') => ({
    sleepSeconds,
    alignmentStatus,
  });

  it('(a) caps at moderate and trims duration when sleep is 19799 s', () => {
    const c = ceilingFor(base({ lastNight: night(19799) }));
    expect(c.max).toBe('moderate');
    expect(c.maxDurationS).toBe(2700);
    expect(c.causes).toEqual(['short sleep last night']);
    expect(c.reasons).toContainEqual({
      metric: 'sleep_last_night',
      from: ASOF,
      to: ASOF,
      value: 19799 / 3600,
      unit: 'h',
      n: 1,
    });
  });

  it('(b) leaves the ceiling alone at exactly 19800 s', () => {
    const c = ceilingFor(base({ lastNight: night(19800) }));
    expect(c.max).toBe('hard');
    expect(c.maxDurationS).toBeNull();
    expect(c.causes).toEqual([]);
  });

  it('(c) caps at moderate for a BEHIND sleep window with enough sleep', () => {
    const c = ceilingFor(base({ lastNight: night(28000, 'BEHIND') }));
    expect(c.max).toBe('moderate');
    expect(c.causes).toEqual(['sleep window behind']);
    expect(c.maxDurationS).toBe(2700);
  });

  it('(d) adds no cap for ALIGNED, lowercase behind, or null status with enough sleep', () => {
    for (const status of ['ALIGNED', 'behind', null]) {
      const c = ceilingFor(base({ lastNight: night(28000, status) }));
      expect(c.max).toBe('hard');
      expect(c.causes).toEqual([]);
      expect(c.maxDurationS).toBeNull();
    }
  });

  it('(e) adds no cap when there is no sleep input, or sleep is null or 0 s', () => {
    expect(ceilingFor(base()).causes).toEqual([]);
    expect(ceilingFor(base({ lastNight: null })).causes).toEqual([]);
    expect(ceilingFor(base({ lastNight: night(null) })).causes).toEqual([]);
    const zero = ceilingFor(base({ lastNight: night(0) }));
    expect(zero.max).toBe('hard');
    expect(zero.causes).toEqual([]);
  });

  it('(f) reports both causes and a single moderate cap when short and behind', () => {
    const c = ceilingFor(base({ lastNight: night(18000, 'BEHIND') }));
    expect(c.max).toBe('moderate');
    expect(c.causes).toEqual(['short sleep last night', 'sleep window behind']);
    expect(c.causes.filter((x) => x === 'short sleep last night')).toHaveLength(1);
  });

  it('(g) never raises the duration above an existing easy cap', () => {
    const shortLowMedian = ceilingFor(
      base({
        readiness: ready('take it easy'),
        medianEasyDurationS: 1800,
        lastNight: night(18000),
      })
    );
    expect(shortLowMedian.max).toBe('easy');
    expect(shortLowMedian.maxDurationS).toBe(1800);

    const shortHighMedian = ceilingFor(
      base({
        readiness: ready('take it easy'),
        medianEasyDurationS: 5400,
        lastNight: night(18000),
      })
    );
    expect(shortHighMedian.maxDurationS).toBe(2700);
  });

  it('(h) never sets impactFlush', () => {
    expect(ceilingFor(base({ lastNight: night(18000, 'BEHIND') })).impactFlush).toBe(false);
  });
});
