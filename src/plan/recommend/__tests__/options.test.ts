import type { Template } from '../../library/library';
import type { Ceiling } from '../ceiling';
import type { ExploreEntry } from '../explore';
import { LIBRARY_OPTION_LIMIT, RANKERS, isoWeekday, slotSecondsOn, todayOptions } from '../options';

const TODAY = '2030-03-10';
const EXPLORE: ExploreEntry = {
  key: 'mobility-flow',
  family: 'mobility',
  kind: 'flow',
  intensity: 'easy',
  durationS: 1200,
  label: 'Mobility flow',
  why: 'Gentle.',
  phases: [],
};
const ceil = (max: Ceiling['max'], over: Partial<Ceiling> = {}): Ceiling => ({
  max,
  maxDurationS: null,
  causes: [],
  reasons: [],
  alert: false,
  impactFlush: false,
  ...over,
});

function tpl(over: Partial<Template> & { key: string }): Template {
  return {
    family: 'run',
    intensity: 'easy',
    bucket: 'medium',
    teLabel: null,
    count: 3,
    lastDone: '2030-03-01',
    medianDurationS: 1800,
    medianDistanceM: null,
    medianAvgHr: null,
    medianTrainingLoad: null,
    sampleActivityIds: [],
    ...over,
  };
}

const base = {
  explore: EXPLORE,
  today: TODAY,
  trainingSlots: [],
  recentActivities: [],
  library: [] as Template[],
};

describe('todayOptions structure', () => {
  it('always has exactly one explore and one rest', () => {
    const lib = [tpl({ key: 'a' }), tpl({ key: 'b', family: 'ride' })];
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('hard') });
    expect(opts.filter((o) => o.source === 'explore')).toHaveLength(1);
    expect(opts.filter((o) => o.source === 'rest')).toHaveLength(1);
  });

  it('caps library options at the limit', () => {
    const lib = Array.from({ length: 6 }, (_, i) => tpl({ key: `k${i}`, family: `f${i}` }));
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('hard') });
    expect(opts.filter((o) => o.source === 'library')).toHaveLength(LIBRARY_OPTION_LIMIT);
  });

  it('rest comes last normally and first when the ceiling is rest', () => {
    const normal = todayOptions({ ...base, ceiling: ceil('hard') });
    expect(normal.at(-1)?.source).toBe('rest');
    const restDay = todayOptions({ ...base, ceiling: ceil('rest') });
    expect(restDay.at(0)?.source).toBe('rest');
  });

  it('rest comes first when an alert is active', () => {
    const opts = todayOptions({ ...base, ceiling: ceil('easy', { alert: true }) });
    expect(opts.at(0)?.source).toBe('rest');
  });

  it('rest ceiling offers no library sessions', () => {
    const opts = todayOptions({
      ...base,
      library: [tpl({ key: 'a', intensity: 'easy' })],
      ceiling: ceil('rest'),
    });
    expect(opts.some((o) => o.source === 'library')).toBe(false);
  });

  it('empty library gives rest and explore only', () => {
    const opts = todayOptions({ ...base, ceiling: ceil('hard') });
    expect(opts.map((o) => o.source).sort()).toEqual(['explore', 'rest']);
  });

  it('every option carries a reason and evidence array', () => {
    const opts = todayOptions({ ...base, library: [tpl({ key: 'a' })], ceiling: ceil('hard') });
    for (const o of opts) {
      expect(o.reason.length).toBeGreaterThan(0);
      expect(Array.isArray(o.evidence)).toBe(true);
    }
  });
});

describe('todayOptions ceiling and ranking', () => {
  it('never offers an intensity above the ceiling', () => {
    const lib = [
      tpl({ key: 'h', intensity: 'hard', family: 'run' }),
      tpl({ key: 'm', intensity: 'moderate', family: 'ride' }),
      tpl({ key: 'e', intensity: 'easy', family: 'walk' }),
    ];
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('moderate') });
    expect(opts.map((o) => o.id)).not.toContain('h');
  });

  it('prefers the template closest to the ceiling', () => {
    const lib = [
      tpl({ key: 'easy', intensity: 'easy', family: 'walk' }),
      tpl({ key: 'mod', intensity: 'moderate', family: 'ride' }),
    ];
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('moderate') });
    expect(opts.find((o) => o.source === 'library')?.id).toBe('mod');
  });

  it('avoids yesterday family when the rest is equal', () => {
    const lib = [
      tpl({ key: 'run-a', family: 'run', lastDone: '2030-01-01' }),
      tpl({ key: 'ride-a', family: 'ride', lastDone: '2030-02-01' }),
    ];
    const opts = todayOptions({
      ...base,
      library: lib,
      ceiling: ceil('easy'),
      recentActivities: [{ family: 'run', intensity: 'easy', date: '2030-03-09' }],
    });
    expect(opts.find((o) => o.source === 'library')?.id).toBe('ride-a');
  });

  it('prefers the least recently done when everything else is equal', () => {
    const lib = [
      tpl({ key: 'new', family: 'run', lastDone: '2030-03-01' }),
      tpl({ key: 'old', family: 'walk', lastDone: '2029-06-01' }),
    ];
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('easy') });
    expect(opts.find((o) => o.source === 'library')?.id).toBe('old');
  });

  it('uses key as the final tie-breaker', () => {
    const lib = [
      tpl({ key: 'b', family: 'walk', lastDone: '2030-03-01' }),
      tpl({ key: 'a', family: 'ride', lastDone: '2030-03-01' }),
    ];
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('easy') });
    expect(opts.find((o) => o.source === 'library')?.id).toBe('a');
  });

  it('prefers a template that fits today training slot', () => {
    // 2030-03-10 is a Sunday (weekday 7). A 30 min slot.
    const slots = [{ weekday: 7, start: '10:00', end: '10:30', active: true }];
    const lib = [
      tpl({ key: 'long', family: 'walk', medianDurationS: 3600, lastDone: '2029-01-01' }),
      tpl({ key: 'short', family: 'ride', medianDurationS: 1500, lastDone: '2030-03-01' }),
    ];
    const opts = todayOptions({
      ...base,
      library: lib,
      ceiling: ceil('easy'),
      trainingSlots: slots,
    });
    expect(opts.find((o) => o.source === 'library')?.id).toBe('short');
  });

  it('clamps duration to the ceiling cap', () => {
    const lib = [tpl({ key: 'long', medianDurationS: 3600, intensity: 'easy' })];
    const opts = todayOptions({
      ...base,
      library: lib,
      ceiling: ceil('easy', { maxDurationS: 2700 }),
    });
    expect(opts.find((o) => o.id === 'long')?.durationS).toBe(2700);
  });

  it('explore duration is clamped too', () => {
    const opts = todayOptions({
      ...base,
      explore: { ...EXPLORE, durationS: 5000 },
      ceiling: ceil('easy', { maxDurationS: 2700 }),
    });
    expect(opts.find((o) => o.source === 'explore')?.durationS).toBe(2700);
  });

  it('explore option carries the entry phases when not clamped', () => {
    const phases = [
      { part: 'warmup' as const, durationS: 600, detail: 'warm' },
      { part: 'main' as const, durationS: 2700, detail: 'main' },
      { part: 'cooldown' as const, durationS: 300, detail: 'cool' },
    ];
    const opts = todayOptions({
      ...base,
      explore: { ...EXPLORE, durationS: 3600, phases },
      ceiling: ceil('hard'),
    });
    expect(opts.find((o) => o.source === 'explore')?.phases).toEqual(phases);
  });

  it('explore phases are trimmed to the duration cap and sum to durationS', () => {
    const opts = todayOptions({
      ...base,
      explore: {
        ...EXPLORE,
        durationS: 3600,
        phases: [
          { part: 'warmup', durationS: 600, detail: 'warm' },
          { part: 'main', durationS: 2700, detail: 'main' },
          { part: 'cooldown', durationS: 300, detail: 'cool' },
        ],
      },
      ceiling: ceil('easy', { maxDurationS: 1200 }),
    });
    const explore = opts.find((o) => o.source === 'explore');
    expect(explore?.durationS).toBe(1200);
    expect(explore?.phases?.reduce((s, p) => s + p.durationS, 0)).toBe(1200);
  });

  it('library and rest options have no phases key', () => {
    const opts = todayOptions({
      ...base,
      library: [tpl({ key: 'a' })],
      ceiling: ceil('hard'),
    });
    expect(opts.find((o) => o.source === 'library')).not.toHaveProperty('phases');
    expect(opts.find((o) => o.source === 'rest')).not.toHaveProperty('phases');
  });

  it('ids are stable across calls', () => {
    const lib = [tpl({ key: 'a' })];
    const one = todayOptions({ ...base, library: lib, ceiling: ceil('hard') }).map((o) => o.id);
    const two = todayOptions({ ...base, library: lib, ceiling: ceil('hard') }).map((o) => o.id);
    expect(one).toEqual(two);
  });

  it('exposes the ranker list in order', () => {
    expect(RANKERS.length).toBeGreaterThanOrEqual(4);
  });
});

describe('slot helpers', () => {
  it('isoWeekday maps Monday to 1 and Sunday to 7', () => {
    expect(isoWeekday('2030-03-11')).toBe(1);
    expect(isoWeekday('2030-03-10')).toBe(7);
  });

  it('slotSecondsOn returns null without an active slot that day', () => {
    expect(
      slotSecondsOn('2030-03-10', [{ weekday: 1, start: '08:00', end: '09:00', active: true }])
    ).toBeNull();
    expect(
      slotSecondsOn('2030-03-11', [{ weekday: 1, start: '08:00', end: '08:45', active: false }])
    ).toBeNull();
  });
});
