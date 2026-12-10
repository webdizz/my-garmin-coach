import type { Template } from '../../library/library';
import {
  EXPLORE_CATALOG,
  hashDay,
  pickExplore,
  type ExploreEntry,
  type RecentFact,
} from '../explore';
import type { Ceiling } from '../ceiling';

// Synthetic catalogue entries only. Each test keeps the candidate pool small enough that the
// expected pick is exact, or loops over many days when the rule is "never picks X".
const TODAY = '2030-03-10';
const DAYS = Array.from({ length: 30 }, (_, i) => `2030-04-${String(i + 1).padStart(2, '0')}`);

const ceil = (max: Ceiling['max']): Ceiling => ({
  max,
  maxDurationS: null,
  causes: [],
  reasons: [],
  alert: false,
  impactFlush: false,
});
const entry = (key: string, over: Partial<ExploreEntry> = {}): ExploreEntry => ({
  key,
  family: 'run',
  kind: 'k',
  intensity: 'easy',
  durationS: 1800,
  label: 'L',
  why: 'W',
  phases: [],
  ...over,
});
const template = (over: Partial<Template> = {}): Template => ({
  key: 't',
  family: 'run',
  intensity: 'easy',
  bucket: 'medium',
  teLabel: null,
  count: 3,
  lastDone: TODAY,
  medianDurationS: 1800,
  medianDistanceM: null,
  medianAvgHr: null,
  medianTrainingLoad: null,
  sampleActivityIds: [],
  ...over,
});
const fact = (family: string, intensity: RecentFact['intensity'], date: string): RecentFact => ({
  family,
  intensity,
  date,
});

describe('pickExplore ceiling fit', () => {
  it('easy ceiling never offers moderate or hard', () => {
    const catalog = [
      entry('a'),
      entry('b', { intensity: 'moderate' }),
      entry('c', { intensity: 'hard' }),
    ];
    for (const day of DAYS) expect(pickExplore(catalog, [], ceil('easy'), [], day).key).toBe('a');
  });

  it('moderate ceiling offers easy and moderate, never hard', () => {
    const catalog = [
      entry('a'),
      entry('b', { intensity: 'moderate' }),
      entry('c', { intensity: 'hard' }),
    ];
    for (const day of DAYS) {
      expect(['a', 'b']).toContain(pickExplore(catalog, [], ceil('moderate'), [], day).key);
    }
  });

  it('hard ceiling offers a hard entry', () => {
    expect(pickExplore([entry('c', { intensity: 'hard' })], [], ceil('hard'), [], TODAY).key).toBe(
      'c'
    );
  });

  it('rest ceiling over the real catalogue alternates between the two easy mobility ideas', () => {
    const picks = new Set(
      DAYS.map((day) => pickExplore(EXPLORE_CATALOG, [], ceil('rest'), [], day).key)
    );
    expect([...picks].sort()).toEqual(['mobility-breath', 'mobility-flow']);
  });

  it('rest ceiling offers only easy mobility', () => {
    const catalog = [
      entry('r', { family: 'run' }),
      entry('mm', { family: 'mobility', intensity: 'moderate' }),
      entry('me', { family: 'mobility', intensity: 'easy' }),
    ];
    for (const day of DAYS) expect(pickExplore(catalog, [], ceil('rest'), [], day).key).toBe('me');
  });
});

describe('pickExplore weather preference', () => {
  it('indoor preference picks only indoor families', () => {
    const catalog = [
      entry('r', { family: 'run' }),
      entry('s', { family: 'strength' }),
      entry('m', { family: 'mobility' }),
    ];
    for (const day of DAYS) {
      expect(['s', 'm']).toContain(pickExplore(catalog, [], ceil('easy'), [], day, 'indoor').key);
    }
  });

  it('outdoor preference picks only outdoor families', () => {
    const catalog = [
      entry('s', { family: 'strength' }),
      entry('r', { family: 'run' }),
      entry('w', { family: 'walk' }),
    ];
    for (const day of DAYS) {
      expect(['r', 'w']).toContain(pickExplore(catalog, [], ceil('easy'), [], day, 'outdoor').key);
    }
  });

  it('falls back to every fitting entry when no indoor one fits', () => {
    const catalog = [
      entry('r', { family: 'run' }),
      entry('sh', { family: 'strength', intensity: 'hard' }),
    ];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], ceil('easy'), [], day, 'indoor').key).toBe('r');
    }
  });

  it('with no preference both families are candidates', () => {
    const catalog = [entry('s', { family: 'strength' }), entry('r', { family: 'run' })];
    const picks = new Set(DAYS.map((day) => pickExplore(catalog, [], ceil('easy'), [], day).key));
    expect([...picks].sort()).toEqual(['r', 's']);
  });
});

describe('pickExplore library and recency exclusions', () => {
  it('skips an entry whose family, intensity and duration bucket is already in the library', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const lib = [template({ family: 'run', intensity: 'easy', bucket: 'medium' })];
    expect(pickExplore(catalog, lib, ceil('easy'), [], TODAY).key).toBe('w');
  });

  it('a library template with another duration bucket does not exclude the entry', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const lib = [template({ family: 'run', intensity: 'easy', bucket: 'long' })];
    expect(pickExplore(catalog, lib, ceil('easy'), [], TODAY).key).toBe('r');
  });

  it('a library template with another intensity or family does not exclude the entry', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    expect(
      pickExplore(catalog, [template({ intensity: 'moderate' })], ceil('easy'), [], TODAY).key
    ).toBe('r');
    expect(pickExplore(catalog, [template({ family: 'walk' })], ceil('easy'), [], TODAY).key).toBe(
      'r'
    );
  });

  it('a run done today is recent, so the run is not new', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    expect(pickExplore(catalog, [], ceil('easy'), [fact('run', 'easy', TODAY)], TODAY).key).toBe(
      'w'
    );
  });

  it('a session dated after today is not recent', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    expect(
      pickExplore(catalog, [], ceil('easy'), [fact('run', 'easy', '2030-03-11')], TODAY).key
    ).toBe('r');
  });

  it('a recent session of another intensity does not make the entry recent', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    expect(
      pickExplore(catalog, [], ceil('easy'), [fact('run', 'moderate', '2030-03-09')], TODAY).key
    ).toBe('r');
  });

  it('a run done 89 days back is recent, 90 days back is not', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    expect(
      pickExplore(catalog, [], ceil('easy'), [fact('run', 'easy', '2029-12-11')], TODAY).key
    ).toBe('w');
    expect(
      pickExplore(catalog, [], ceil('easy'), [fact('run', 'easy', '2029-12-10')], TODAY).key
    ).toBe('r');
  });
});

describe('pickExplore familiar families', () => {
  it('prefers an entry from a family the user already does, from recent history', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const recent = [fact('walk', 'easy', '2029-12-01')];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], ceil('easy'), recent, day).key).toBe('w');
    }
  });

  it('prefers an entry from a family in the library', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const lib = [template({ family: 'walk', intensity: 'moderate' })];
    for (const day of DAYS) {
      expect(pickExplore(catalog, lib, ceil('easy'), [], day).key).toBe('w');
    }
  });
});

describe('pickExplore day hash', () => {
  it('chooses by the day hash over the candidates sorted by key', () => {
    const a = entry('key-a');
    const b = entry('key-b');
    expect(hashDay(TODAY) % 2).toBe(0);
    expect(pickExplore([a, b], [], ceil('easy'), [], TODAY).key).toBe('key-a');
    expect(pickExplore([b, a], [], ceil('easy'), [], TODAY).key).toBe('key-a');
    expect(pickExplore([a, b], [], ceil('easy'), [], '2030-03-11').key).toBe('key-b');
  });

  it('pins the FNV-1a hash values the choice depends on', () => {
    expect(hashDay('')).toBe(0x811c9dc5);
    expect(hashDay(TODAY)).toBe(672505048);
    expect(hashDay('2030-03-11')).toBe(689282667);
  });
});

describe('pickExplore mobility fallback', () => {
  it('takes the lowest level first, then the shortest, then the key', () => {
    const catalog = [
      entry('mH', { family: 'mobility', intensity: 'hard', durationS: 300 }),
      entry('mM', { family: 'mobility', intensity: 'moderate', durationS: 1800 }),
      entry('mM2', { family: 'mobility', intensity: 'moderate', durationS: 900 }),
      entry('mM1', { family: 'mobility', intensity: 'moderate', durationS: 900 }),
    ];
    expect(pickExplore(catalog, [], ceil('rest'), [], TODAY).key).toBe('mM1');
  });

  it('throws when the catalogue has no mobility entry to fall back to', () => {
    expect(() => pickExplore([entry('r')], [], ceil('rest'), [], TODAY)).toThrow(
      'EXPLORE_CATALOG needs at least one mobility entry'
    );
  });

  it('falls back to every fitting idea when all of them were done recently', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const recent = [fact('run', 'easy', TODAY), fact('walk', 'easy', TODAY)];
    for (const day of DAYS) {
      expect(['r', 'w']).toContain(pickExplore(catalog, [], ceil('easy'), recent, day).key);
    }
  });
});

describe('pickExplore on a Low-Impact Flush day', () => {
  const flushCeil: Ceiling = { ...ceil('easy'), impactFlush: true };

  it('drops runs, so a run plus a walk always gives the walk', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, [], day).key).toBe('w');
    }
  });

  it('drops runs, so a run plus mobility always gives the mobility', () => {
    const catalog = [entry('r'), entry('m', { family: 'mobility' })];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, [], day).key).toBe('m');
    }
  });

  it('with only runs and no mobility idea, the mobility fallback has nothing to offer', () => {
    expect(() => pickExplore([entry('r')], [], flushCeil, [], TODAY)).toThrow(
      'EXPLORE_CATALOG needs at least one mobility entry'
    );
  });

  it('prefers a flush entry over a plain walk and a mobility idea', () => {
    const catalog = [
      entry('w1', { family: 'walk' }),
      entry('f', { family: 'walk', flush: true }),
      entry('m', { family: 'mobility' }),
    ];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, [], day).key).toBe('f');
    }
  });

  it('keeps preferring the flush entry when the user walked recently', () => {
    const catalog = [
      entry('w1', { family: 'walk' }),
      entry('f', { family: 'walk', flush: true }),
      entry('m', { family: 'mobility' }),
    ];
    const recent = [fact('walk', 'easy', TODAY)];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, recent, day).key).toBe('f');
    }
  });

  it('prefers indoor flush entries on a wet flush day', () => {
    const catalog = [
      entry('fw', { family: 'walk', flush: true }),
      entry('fs', { family: 'strength', flush: true }),
    ];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, [], day, 'indoor').key).toBe('fs');
    }
  });

  it('weather runs before the flush narrowing: wet day with only an outdoor flush idea gives the indoor idea', () => {
    const catalog = [
      entry('fw', { family: 'walk', flush: true }),
      entry('s', { family: 'strength' }),
    ];
    for (const day of DAYS) {
      expect(pickExplore(catalog, [], flushCeil, [], day, 'indoor').key).toBe('s');
    }
  });

  it('without a flush day the flush preference does not apply', () => {
    const catalog = [
      entry('fw', { family: 'walk', flush: true }),
      entry('w', { family: 'walk' }),
      entry('fs', { family: 'strength', flush: true }),
    ];
    const picks = new Set(DAYS.map((day) => pickExplore(catalog, [], ceil('easy'), [], day).key));
    expect(picks.has('w')).toBe(true);
  });

  it('without a flush day runs are still candidates', () => {
    const catalog = [entry('r'), entry('w', { family: 'walk' })];
    const picks = new Set(DAYS.map((day) => pickExplore(catalog, [], ceil('easy'), [], day).key));
    expect(picks.has('r')).toBe(true);
  });
});
