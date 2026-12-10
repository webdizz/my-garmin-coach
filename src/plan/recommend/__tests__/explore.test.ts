import type { Template } from '../../library/library';
import {
  EXPLORE_CATALOG,
  EXPLORE_RECENT_DAYS,
  hashDay,
  pickExplore,
  type ExploreEntry,
  type RecentFact,
} from '../explore';
import type { Ceiling } from '../ceiling';

const TODAY = '2030-03-10';
const ceil = (max: Ceiling['max']): Ceiling => ({
  max,
  maxDurationS: null,
  causes: [],
  reasons: [],
  alert: false,
  impactFlush: false,
});

describe('pickExplore', () => {
  it('is deterministic for the same day', () => {
    const a = pickExplore(EXPLORE_CATALOG, [], ceil('hard'), [], TODAY);
    const b = pickExplore(EXPLORE_CATALOG, [], ceil('hard'), [], TODAY);
    expect(a).toEqual(b);
  });

  it('never returns an entry above the ceiling, for every ceiling', () => {
    const rank = { easy: 1, moderate: 2, hard: 3 } as const;
    for (const max of ['easy', 'moderate', 'hard'] as const) {
      for (let d = 0; d < 30; d++) {
        const day = `2030-04-${String(d + 1).padStart(2, '0')}`;
        const e = pickExplore(EXPLORE_CATALOG, [], ceil(max), [], day);
        expect(rank[e.intensity]).toBeLessThanOrEqual(rank[max]);
      }
    }
  });

  it('rest ceiling gives a mobility entry', () => {
    const e = pickExplore(EXPLORE_CATALOG, [], ceil('rest'), [], TODAY);
    expect(e.family).toBe('mobility');
    expect(e.intensity).toBe('easy');
  });

  it('falls back to the lowest mobility entry when nothing fits', () => {
    const onlyHard: ExploreEntry[] = [
      {
        key: 'x-hard',
        family: 'run',
        kind: 'x',
        intensity: 'hard',
        durationS: 60,
        label: 'x',
        why: 'x',
        phases: [],
      },
      {
        key: 'm-breath',
        family: 'mobility',
        kind: 'b',
        intensity: 'easy',
        durationS: 600,
        label: 'b',
        why: 'b',
        phases: [],
      },
      {
        key: 'm-hard',
        family: 'mobility',
        kind: 'h',
        intensity: 'hard',
        durationS: 60,
        label: 'h',
        why: 'h',
        phases: [],
      },
    ];
    expect(pickExplore(onlyHard, [], ceil('easy'), [], TODAY).key).toBe('m-breath');
  });

  it('skips a family+intensity done within the last 90 days', () => {
    const recent: RecentFact[] = [{ family: 'run', intensity: 'easy', date: '2030-02-01' }];
    const catalog = EXPLORE_CATALOG.filter((e) => e.family === 'run' && e.intensity === 'easy');
    const other = EXPLORE_CATALOG.filter((e) => e.family !== 'run');
    const picked = pickExplore([...catalog, ...other], [], ceil('easy'), recent, TODAY);
    expect(picked.family).not.toBe('run');
  });

  it('a run done 89 days back is still recent, 90 days back is not', () => {
    expect(EXPLORE_RECENT_DAYS).toBe(90);
    const runEasy = EXPLORE_CATALOG.find((e) => e.key === 'run-long-easy') as ExploreEntry;
    const walk = EXPLORE_CATALOG.find((e) => e.key === 'walk-brisk') as ExploreEntry;
    const catalog = [runEasy, walk];
    const day89 = '2029-12-11'; // 89 days before 2030-03-10
    const day90 = '2029-12-10'; // 90 days before
    expect(
      pickExplore(
        catalog,
        [],
        ceil('easy'),
        [{ family: 'run', intensity: 'easy', date: day89 }],
        TODAY
      ).key
    ).toBe('walk-brisk');
    expect(['run-long-easy', 'walk-brisk']).toContain(
      pickExplore(
        catalog,
        [],
        ceil('easy'),
        [{ family: 'run', intensity: 'easy', date: day90 }],
        TODAY
      ).key
    );
  });

  it('skips a library template with the same family, intensity and duration bucket', () => {
    const lib: Template[] = [
      {
        key: 'run|easy|medium|-',
        family: 'run',
        intensity: 'easy',
        bucket: 'medium',
        teLabel: null,
        count: 5,
        lastDone: TODAY,
        medianDurationS: 1800,
        medianDistanceM: null,
        medianAvgHr: null,
        medianTrainingLoad: null,
        sampleActivityIds: [],
      },
    ];
    const catalog = EXPLORE_CATALOG.filter((e) => e.family === 'run' && e.intensity === 'easy');
    const other = EXPLORE_CATALOG.filter((e) => e.family === 'walk');
    const picked = pickExplore([...catalog, ...other], lib, ceil('easy'), [], TODAY);
    expect(picked.family).toBe('walk');
  });

  it('hashDay is stable and differs across days', () => {
    expect(hashDay(TODAY)).toBe(hashDay(TODAY));
    expect(hashDay(TODAY)).not.toBe(hashDay('2030-03-11'));
  });
});
