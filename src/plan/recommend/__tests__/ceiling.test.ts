import { CEILING_CONFIG, ceilingFor, type CeilingInput, type RecentSession } from '../ceiling';
import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import type { LoadResult, ReadinessResult, Signal } from '@/metrics/types';

const ASOF = '2030-03-10';
const ready = (label: 'ready' | 'good to train' | 'take it easy' | 'rest'): ReadinessResult => ({
  score: 80,
  label,
  components: [],
  reason: null,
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

describe('ceilingFor readiness', () => {
  it.each([
    ['ready', 'hard'],
    ['good to train', 'moderate'],
    ['take it easy', 'easy'],
    ['rest', 'rest'],
  ] as const)('readiness %s caps at %s', (label, max) => {
    expect(ceilingFor(base({ readiness: ready(label) })).max).toBe(max);
  });

  it('caps at moderate with a reason when readiness has no score', () => {
    const c = ceilingFor(
      base({ readiness: { score: null, label: null, components: [], reason: 'missing' } })
    );
    expect(c.max).toBe('moderate');
    expect(c.causes).toContain('not enough data for readiness');
  });
});

describe('ceilingFor signals', () => {
  it('alert forces easy and adds the note and clinician hint', () => {
    const c = ceilingFor(base({ signals: [signal('alert')] }));
    expect(c.max).toBe('easy');
    expect(c.alert).toBe(true);
    expect(c.note).toBe(`${INFORMATIONAL_NOTE} ${CEILING_CONFIG.clinicianHint}`);
  });

  it('watch steps hard down to moderate', () => {
    expect(ceilingFor(base({ signals: [signal('watch')] })).max).toBe('moderate');
  });

  it('watch steps moderate down to easy', () => {
    expect(
      ceilingFor(base({ readiness: ready('good to train'), signals: [signal('watch')] })).max
    ).toBe('easy');
  });

  it('watch never drops easy to rest', () => {
    expect(
      ceilingFor(base({ readiness: ready('take it easy'), signals: [signal('watch')] })).max
    ).toBe('easy');
  });

  it('info signals change nothing', () => {
    const c = ceilingFor(base({ signals: [signal('info')] }));
    expect(c.max).toBe('hard');
    expect(c.alert).toBe(false);
    expect(c.note).toBeUndefined();
  });
});

describe('ceilingFor load', () => {
  it('very_high caps at easy', () => {
    expect(ceilingFor(base({ load: load('very_high') })).max).toBe('easy');
  });

  it('high caps at moderate', () => {
    expect(ceilingFor(base({ load: load('high') })).max).toBe('moderate');
  });

  it('optimal and low do not cap', () => {
    expect(ceilingFor(base({ load: load('optimal') })).max).toBe('hard');
    expect(ceilingFor(base({ load: load('low') })).max).toBe('hard');
  });
});

describe('ceilingFor recent hard session', () => {
  it('today caps at easy', () => {
    const c = ceilingFor(base({ recent: [{ date: ASOF, intensity: 'hard' }] }));
    expect(c.max).toBe('easy');
    expect(c.causes).toContain('hard session in the last 24 h');
  });

  it('yesterday caps at easy', () => {
    expect(ceilingFor(base({ recent: [{ date: '2030-03-09', intensity: 'hard' }] })).max).toBe(
      'easy'
    );
  });

  it('two days ago caps at moderate', () => {
    const c = ceilingFor(base({ recent: [{ date: '2030-03-08', intensity: 'hard' }] }));
    expect(c.max).toBe('moderate');
    expect(c.causes).toContain('hard session in the last 48 h');
  });

  it('three days ago is outside the window', () => {
    expect(ceilingFor(base({ recent: [{ date: '2030-03-07', intensity: 'hard' }] })).max).toBe(
      'hard'
    );
  });

  it('the most recent hard session decides the cap', () => {
    const c = ceilingFor(
      base({
        recent: [
          { date: '2030-03-08', intensity: 'hard' },
          { date: '2030-03-09', intensity: 'hard' },
        ],
      })
    );
    expect(c.max).toBe('easy');
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'days_since_hard_session', from: '2030-03-09', value: 1 })
    );
  });

  it('a moderate or unknown session does not cap', () => {
    expect(
      ceilingFor(
        base({
          recent: [
            { date: ASOF, intensity: 'moderate' },
            { date: ASOF, intensity: null },
          ],
        })
      ).max
    ).toBe('hard');
  });

  it('a session dated after asOf is ignored', () => {
    expect(ceilingFor(base({ recent: [{ date: '2030-03-11', intensity: 'hard' }] })).max).toBe(
      'hard'
    );
  });
});

describe('ceilingFor duration cap and minimum', () => {
  it('easy uses the default 45 min when there is no easy history', () => {
    const c = ceilingFor(base({ readiness: ready('take it easy') }));
    expect(c.maxDurationS).toBe(CEILING_CONFIG.defaultEasyDurationS);
  });

  it('easy uses the user median when given', () => {
    const c = ceilingFor(base({ readiness: ready('take it easy'), medianEasyDurationS: 1800 }));
    expect(c.maxDurationS).toBe(1800);
  });

  it('moderate and hard have no duration cap', () => {
    expect(ceilingFor(base({ readiness: ready('good to train') })).maxDurationS).toBeNull();
    expect(ceilingFor(base()).maxDurationS).toBeNull();
  });

  it('the lowest cap wins across rules', () => {
    const c = ceilingFor(
      base({
        readiness: ready('good to train'),
        load: load('very_high'),
        recent: [{ date: ASOF, intensity: 'hard' }],
      })
    );
    expect(c.max).toBe('easy');
  });

  it('a rule never raises the ceiling', () => {
    expect(ceilingFor(base({ readiness: ready('rest'), load: load('optimal') })).max).toBe('rest');
  });

  it('applied rules add evidence and causes', () => {
    const c = ceilingFor(
      base({ readiness: ready('good to train'), signals: [signal('alert')], load: load('high') })
    );
    expect(c.reasons.length).toBeGreaterThan(0);
    expect(c.causes).toEqual(
      expect.arrayContaining([
        'readiness good to train',
        'health alert signal',
        'training load high',
      ])
    );
  });

  it('every reason carries numbers', () => {
    const c = ceilingFor(
      base({ readiness: ready('take it easy'), recent: [{ date: ASOF, intensity: 'hard' }] })
    );
    for (const r of c.reasons) expect(Number.isFinite(r.value)).toBe(true);
  });
});

describe('ceilingFor impact streak (GC-48)', () => {
  const run = (date: string, cadence: number | null = 150): RecentSession => ({
    date,
    intensity: 'easy',
    cadence,
    kind: 'run',
  });
  it('three consecutive impact days flush the ceiling to easy', () => {
    const c = ceilingFor(
      base({
        recent: [run('2030-03-10'), run('2030-03-09'), run('2030-03-08')],
      })
    );
    expect(c.max).toBe('easy');
    expect(c.impactFlush).toBe(true);
    expect(c.causes).toContain('3 consecutive impact days');
  });
  it('two impact days do not flush', () => {
    const c = ceilingFor(base({ recent: [run('2030-03-10'), run('2030-03-09')] }));
    expect(c.impactFlush).toBe(false);
    expect(c.causes).not.toContain('3 consecutive impact days');
  });
  it('a gap in the streak resets it', () => {
    const c = ceilingFor(
      base({ recent: [run('2030-03-10'), run('2030-03-09'), run('2030-03-07')] })
    );
    expect(c.impactFlush).toBe(false);
  });
  it('cadence at or below 145 spm is not an impact day', () => {
    const c = ceilingFor(
      base({
        recent: [run('2030-03-10', 145), run('2030-03-09', 145), run('2030-03-08', 145)],
      })
    );
    expect(c.impactFlush).toBe(false);
  });
  it('a run without cadence data is not an impact day', () => {
    const c = ceilingFor(
      base({
        recent: [run('2030-03-10', null), run('2030-03-09'), run('2030-03-08')],
      })
    );
    expect(c.impactFlush).toBe(false);
  });
  it('the flush never raises a lower ceiling', () => {
    const c = ceilingFor(
      base({
        readiness: ready('rest'),
        recent: [run('2030-03-10'), run('2030-03-09'), run('2030-03-08')],
      })
    );
    expect(c.max).toBe('rest');
  });
});

describe('ceilingFor reset day after impact', () => {
  const YESTERDAY = '2030-03-09';
  const run = (date: string, cadence: number | null): RecentSession => ({
    date,
    intensity: 'moderate',
    kind: 'run',
    cadence,
  });

  it('impact yesterday caps hard at moderate with a cause and evidence', () => {
    const c = ceilingFor(base({ recent: [run(YESTERDAY, 160)] }));
    expect(c.max).toBe('moderate');
    expect(c.causes).toContain('impact day yesterday');
    expect(c.reasons).toContainEqual(
      expect.objectContaining({ metric: 'impact_cadence', from: YESTERDAY, value: 160 })
    );
  });

  it('impact two days ago does not cap hard', () => {
    expect(ceilingFor(base({ recent: [run('2030-03-08', 160)] })).max).toBe('hard');
  });

  it('a non-run or cadence-less session yesterday does not cap', () => {
    expect(
      ceilingFor(
        base({ recent: [{ date: YESTERDAY, intensity: 'moderate', kind: 'other', cadence: 160 }] })
      ).max
    ).toBe('hard');
    expect(ceilingFor(base({ recent: [run(YESTERDAY, null)] })).max).toBe('hard');
  });

  it('a run at or below the threshold yesterday does not cap', () => {
    expect(ceilingFor(base({ recent: [run(YESTERDAY, 145)] })).max).toBe('hard');
  });

  it('impact yesterday and today keeps the reset cap and does not flush', () => {
    const c = ceilingFor(base({ recent: [run(YESTERDAY, 160), run(ASOF, 160)] }));
    expect(c.max).toBe('moderate');
    expect(c.impactFlush).toBe(false);
  });

  it('hard exactly 3 days ago with no impact yesterday stays allowed', () => {
    const c = ceilingFor(
      base({ recent: [{ date: '2030-03-07', intensity: 'hard', kind: 'run', cadence: 150 }] })
    );
    expect(c.max).toBe('hard');
  });

  it('hard 2 days ago plus impact yesterday: moderate with both causes', () => {
    const c = ceilingFor(
      base({
        recent: [
          { date: '2030-03-08', intensity: 'hard', kind: 'other', cadence: null },
          run(YESTERDAY, 160),
        ],
      })
    );
    expect(c.max).toBe('moderate');
    expect(c.causes).toEqual(
      expect.arrayContaining(['hard session in the last 48 h', 'impact day yesterday'])
    );
  });
});

describe('CEILING_CONFIG hard spacing', () => {
  it('hardSpacingDays is 3', () => {
    expect(CEILING_CONFIG.hardSpacingDays).toBe(3);
  });
});

describe('ceilingFor weight spike', () => {
  const w = (date: string, grams: number | null) => ({ date, value: grams });
  const prior = [
    w('2030-03-05', 80000),
    w('2030-03-06', 80500),
    w('2030-03-07', 80200),
    w('2030-03-08', 80700),
    w('2030-03-09', 80300),
  ];
  const withToday = (grams: number | null) => [...prior, w(ASOF, grams)];

  it('caps at easy with an impact flush when today is 800 g above the 7-day minimum', () => {
    const c = ceilingFor(base({ morningWeights: withToday(80800) }));
    expect(c.max).toBe('easy');
    expect(c.impactFlush).toBe(true);
    expect(c.causes).toContain('weight spike vs 7-day minimum');
    expect(c.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ metric: 'weight_morning', value: 80.8, unit: 'kg' }),
        expect.objectContaining({ metric: 'weight_7d_min', value: 80, unit: 'kg', n: 5 }),
      ])
    );
  });

  it('does not cap when today is 799 g above the 7-day minimum', () => {
    const c = ceilingFor(base({ morningWeights: withToday(80799) }));
    expect(c.max).toBe('hard');
    expect(c.impactFlush).toBe(false);
    expect(c.causes).not.toContain('weight spike vs 7-day minimum');
  });

  it('does not cap when today has no morning weight', () => {
    const c = ceilingFor(base({ morningWeights: prior }));
    expect(c.max).toBe('hard');
    expect(c.impactFlush).toBe(false);
  });

  it('does not cap when today value is null', () => {
    const c = ceilingFor(base({ morningWeights: withToday(null) }));
    expect(c.max).toBe('hard');
    expect(c.impactFlush).toBe(false);
  });

  it('does not cap with only 2 prior readings even if the spike is present', () => {
    const c = ceilingFor(
      base({ morningWeights: [w('2030-03-08', 80000), w('2030-03-09', 80500), w(ASOF, 81500)] })
    );
    expect(c.max).toBe('hard');
    expect(c.impactFlush).toBe(false);
  });

  it('excludes today and readings outside the 7-day window from the minimum', () => {
    const c = ceilingFor(
      base({
        morningWeights: [
          w('2030-03-02', 70000),
          w('2030-03-03', 80500),
          w('2030-03-05', 80600),
          w('2030-03-06', 80700),
          w('2030-03-07', 80800),
          w(ASOF, 80800),
        ],
      })
    );
    expect(c.max).toBe('hard');
    expect(c.causes).not.toContain('weight spike vs 7-day minimum');
  });

  it('ignores a reading dated today when computing the minimum', () => {
    const c = ceilingFor(
      base({
        morningWeights: [
          w('2030-03-05', 80500),
          w('2030-03-06', 80600),
          w('2030-03-07', 80700),
          w(ASOF, 80900),
        ],
      })
    );
    expect(c.max).toBe('hard');
  });

  it('is unchanged when morningWeights is omitted', () => {
    const c = ceilingFor(base());
    expect(c.max).toBe('hard');
    expect(c.impactFlush).toBe(false);
    expect(c.reasons.find((r) => r.metric === 'weight_morning')).toBeUndefined();
  });

  it('combines a weight spike with an impact streak', () => {
    const c = ceilingFor(
      base({
        morningWeights: withToday(80800),
        recent: ['2030-03-08', '2030-03-09', ASOF].map((date): RecentSession => ({
          date,
          intensity: 'easy',
          kind: 'run',
          cadence: 160,
        })),
      })
    );
    expect(c.max).toBe('easy');
    expect(c.impactFlush).toBe(true);
    expect(c.causes).toEqual(
      expect.arrayContaining([
        'weight spike vs 7-day minimum',
        `${CEILING_CONFIG.impactStreakDays} consecutive impact days`,
      ])
    );
  });
});
