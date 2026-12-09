import type { ActivityRow } from '@/db/schema';
import { buildLibrary, type Template } from '../library';
import { sportFamily } from '../sport';
import { CLASSIFY_CONFIG, classifyIntensity, durationBucket } from '../classify';
import { formatDuration, templateLabel, templateLabels } from '../name';

// Synthetic activities only. No real health data.
const NO_ZONES = { z1: null, z2: null, z3: null, z4: null, z5: null };

function row(over: Partial<ActivityRow>): ActivityRow {
  return {
    id: 'x',
    garminId: 'g',
    date: '2030-01-10',
    startTime: null,
    typeKey: 'running',
    durationS: 2700,
    distanceM: 8000,
    avgHr: 140,
    maxHr: 170,
    teAerobic: 2.5,
    teAnaerobic: 0.2,
    teLabel: 'AEROBIC_BASE',
    trainingLoad: 90,
    avgRunCadence: null,
    hrZone1S: null,
    hrZone2S: null,
    hrZone3S: null,
    hrZone4S: null,
    hrZone5S: null,
    ...over,
  };
}

describe('classifyIntensity', () => {
  it('uses zones first: hard when Z4+Z5 share reaches 20%', () => {
    const zones = { z1: 600, z2: 600, z3: 200, z4: 400, z5: 0 };
    expect(classifyIntensity({ zones, teAerobic: 1, teAnaerobic: 0 })).toBe('hard');
  });

  it('moderate when Z3+ share reaches 30% but Z4+Z5 is below 20%', () => {
    const zones = { z1: 500, z2: 300, z3: 300, z4: 100, z5: 0 };
    expect(classifyIntensity({ zones, teAerobic: 1, teAnaerobic: 0 })).toBe('moderate');
  });

  it('easy when zones show little high-intensity time, regardless of TE', () => {
    const zones = { z1: 900, z2: 100, z3: 0, z4: 0, z5: 0 };
    expect(classifyIntensity({ zones, teAerobic: 5, teAnaerobic: 3 })).toBe('easy');
  });

  it('falls back to training effect when zones are missing', () => {
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: 0, teAnaerobic: 2.0 })).toBe('hard');
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: 4.0, teAnaerobic: 0 })).toBe('hard');
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: 3.0, teAnaerobic: 0 })).toBe('moderate');
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: 2.9, teAnaerobic: 1.9 })).toBe('easy');
  });

  it('applies training-effect boundaries exactly', () => {
    const none = { zones: NO_ZONES };
    expect(classifyIntensity({ ...none, teAerobic: 1.99, teAnaerobic: 1.99 })).toBe('easy');
    expect(classifyIntensity({ ...none, teAerobic: 3.99, teAnaerobic: 0 })).toBe('moderate');
    expect(classifyIntensity({ ...none, teAerobic: 2.99, teAnaerobic: 0 })).toBe('easy');
  });

  it('falls back to TE when zones total zero', () => {
    const zones = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
    expect(classifyIntensity({ zones, teAerobic: 3.5, teAnaerobic: 0 })).toBe('moderate');
  });

  it('is null when neither zones nor TE exist', () => {
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: null, teAnaerobic: null })).toBeNull();
  });

  it('treats a single present TE value as enough', () => {
    expect(classifyIntensity({ zones: NO_ZONES, teAerobic: null, teAnaerobic: 2.5 })).toBe('hard');
  });
});

describe('durationBucket', () => {
  it('short under 30 min, medium 30 to 75 min, long over 75 min', () => {
    expect(durationBucket(29 * 60 + 59)).toBe('short');
    expect(durationBucket(30 * 60)).toBe('medium');
    expect(durationBucket(30 * 60)).toBe('medium');
    expect(durationBucket(75 * 60)).toBe('medium');
    expect(durationBucket(75 * 60 + 1)).toBe('long');
  });
});

describe('sportFamily', () => {
  it('maps known types, keeps unknown raw, and returns null for missing', () => {
    expect(sportFamily('running')).toBe('run');
    expect(sportFamily('trail_running')).toBe('run');
    expect(sportFamily('lap_swimming')).toBe('swim');
    expect(sportFamily('yoga')).toBe('mobility');
    expect(sportFamily('kitesurfing')).toBe('other');
    expect(sportFamily(null)).toBeNull();
  });
});

describe('buildLibrary', () => {
  const asOf = '2030-06-30';

  it('groups by family, intensity, bucket and teLabel, with counts and medians', () => {
    const acts = [
      row({
        garminId: '1',
        durationS: 2400,
        distanceM: 6000,
        avgHr: 130,
        trainingLoad: 60,
        date: '2030-01-01',
      }),
      row({
        garminId: '2',
        durationS: 2700,
        distanceM: 8000,
        avgHr: 140,
        trainingLoad: 80,
        date: '2030-02-01',
      }),
      row({
        garminId: '3',
        durationS: 3000,
        distanceM: 10000,
        avgHr: 150,
        trainingLoad: 100,
        date: '2030-03-01',
      }),
    ];
    const [t] = buildLibrary(acts, asOf);
    expect(t).toMatchObject({
      key: 'run|easy|medium|AEROBIC_BASE',
      family: 'run',
      intensity: 'easy',
      bucket: 'medium',
      teLabel: 'AEROBIC_BASE',
      count: 3,
      lastDone: '2030-03-01',
      medianDurationS: 2700,
      medianDistanceM: 8000,
      medianAvgHr: 140,
      medianTrainingLoad: 80,
    });
  });

  it('averages the two middle values for an even count', () => {
    const acts = [row({ garminId: '1', durationS: 2400 }), row({ garminId: '2', durationS: 3000 })];
    expect(buildLibrary(acts, asOf)[0]?.medianDurationS).toBe(2700);
    const odd = [...acts, row({ garminId: '3', durationS: 3600 })];
    expect(buildLibrary(odd, asOf)[0]?.medianDurationS).toBe(3000);
  });

  it('keeps null medians when no activity has the value', () => {
    const [t] = buildLibrary(
      [
        row({ distanceM: null, avgHr: null, trainingLoad: null }),
        row({ garminId: '2', distanceM: null, avgHr: null, trainingLoad: null }),
      ],
      asOf
    );
    expect(t).toMatchObject({ medianDistanceM: null, medianAvgHr: null, medianTrainingLoad: null });
  });

  it('uses "-" in the key and null teLabel when Garmin gives no label', () => {
    const [t] = buildLibrary([row({ teLabel: null }), row({ garminId: '2', teLabel: null })], asOf);
    expect(t).toMatchObject({ key: 'run|easy|medium|-', teLabel: null });
  });

  it('splits groups when teLabel differs', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', teLabel: 'AEROBIC_BASE' }),
        row({ garminId: '2', teLabel: 'AEROBIC_BASE' }),
        row({ garminId: '3', teLabel: 'VO2MAX' }),
        row({ garminId: '4', teLabel: 'VO2MAX' }),
      ],
      asOf
    );
    expect(lib.map((t) => t.teLabel).sort()).toEqual(['AEROBIC_BASE', 'VO2MAX']);
  });

  it('ignores activities outside the 365-day window or after asOf', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', date: '2029-06-30' }), // 366 days before asOf: out
        row({ garminId: '2', date: '2029-07-01' }), // 365 days back, in window
        row({ garminId: '3', date: '2029-07-01' }),
        row({ garminId: '4', date: '2030-07-01' }), // after asOf: out
      ],
      asOf
    );
    expect(lib).toHaveLength(1);
    expect(lib[0]?.count).toBe(2);
    expect(lib[0]?.lastDone).toBe('2029-07-01');
  });

  it('skips activities with no date, no duration, zero duration, unknown type, or no intensity', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', date: null }),
        row({ garminId: '2', durationS: null }),
        row({ garminId: '3', durationS: 0 }),
        row({ garminId: '4', typeKey: null }),
        row({ garminId: '5', teAerobic: null, teAnaerobic: null, teLabel: null }),
      ],
      asOf
    );
    expect(lib).toEqual([]);
  });

  it('drops templates with count 1 and keeps count 2', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', typeKey: 'cycling' }),
        row({ garminId: '2', typeKey: 'running' }),
        row({ garminId: '3', typeKey: 'running' }),
      ],
      asOf
    );
    expect(lib.map((t) => t.family)).toEqual(['run']);
    expect(buildLibrary([row({ garminId: '1' })], asOf)).toEqual([]);
  });

  it('keeps up to 3 most recent activity ids as samples', () => {
    const acts = ['2030-01-01', '2030-02-01', '2030-03-01', '2030-04-01'].map((date, i) =>
      row({ garminId: `g${i}`, date })
    );
    const [t] = buildLibrary(acts, asOf);
    expect(t.sampleActivityIds).toEqual(['g3', 'g2', 'g1']);
  });

  it('sorts by count desc, then key', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', typeKey: 'cycling' }),
        row({ garminId: '2', typeKey: 'cycling' }),
        row({ garminId: '3', typeKey: 'running' }),
        row({ garminId: '4', typeKey: 'running' }),
        row({ garminId: '5', typeKey: 'running' }),
      ],
      asOf
    );
    expect(lib.map((t) => t.family)).toEqual(['run', 'ride']);
  });

  it('applies intensity boundaries at 20% and 30% zone share', () => {
    const at = (z: { z3: number; z4: number; z5: number; z1: number }) =>
      classifyIntensity({ zones: { z2: 0, ...z }, teAerobic: null, teAnaerobic: null });
    expect(at({ z1: 8001, z3: 0, z4: 1999, z5: 0 })).toBe('easy'); // Z4+Z5 19.99%
    expect(at({ z1: 8000, z3: 0, z4: 2000, z5: 0 })).toBe('hard'); // 20%
    expect(at({ z1: 7001, z3: 0, z4: 0, z5: 0 })).toBe('easy');
    expect(at({ z1: 7000, z3: 3000, z4: 0, z5: 0 })).toBe('moderate'); // 30%
    expect(at({ z1: 7001, z3: 2999, z4: 0, z5: 0 })).toBe('easy'); // 29.99%
  });

  it('rejects an invalid asOf', () => {
    expect(() => buildLibrary([], '2030-02-30')).toThrow('asOf is not a real date');
    expect(() => buildLibrary([], '2030-6-30')).toThrow('asOf must be YYYY-MM-DD');
  });

  it('includes activities dated exactly on asOf and on the first day of the window', () => {
    const lib = buildLibrary(
      [
        row({ garminId: '1', date: asOf }),
        row({ garminId: '2', date: asOf }),
        row({ garminId: '3', date: '2029-07-01', teLabel: 'RECOVERY' }),
        row({ garminId: '4', date: '2029-07-01', teLabel: 'RECOVERY' }),
      ],
      asOf
    );
    expect(lib.map((t) => [t.lastDone, t.count])).toEqual([
      [asOf, 2],
      ['2029-07-01', 2],
    ]);
  });

  it('excludes the day before the window start', () => {
    const lib = buildLibrary(
      [row({ garminId: '1', date: '2029-06-30' }), row({ garminId: '2', date: '2029-06-30' })],
      asOf
    );
    expect(lib).toEqual([]);
  });

  it('skips each invalid row even when it matches a valid group', () => {
    // Short valid rows, so a zero-second row lands in the same `short` group.
    const valid = [
      row({ garminId: 'v1', durationS: 1200 }),
      row({ garminId: 'v2', durationS: 1200 }),
    ];
    const invalid: Partial<ActivityRow>[] = [
      { date: null },
      { durationS: null },
      { durationS: 0 },
      { typeKey: null },
      { teAerobic: null, teAnaerobic: null, teLabel: null },
    ];
    for (const over of invalid) {
      const lib = buildLibrary([...valid, row({ garminId: 'x', ...over })], asOf);
      expect(lib).toHaveLength(1);
      expect(lib[0]?.count).toBe(2);
    }
  });

  it('takes the median of an unsorted group of five', () => {
    const acts = [1500, 300, 900, 1200, 600].map((durationS, i) =>
      row({ garminId: `${i}`, durationS })
    );
    expect(buildLibrary(acts, asOf)[0]?.medianDurationS).toBe(900);
  });

  it('sorts before taking the median of an odd, unsorted group', () => {
    const acts = [3000, 2400, 2700].map((durationS, i) => row({ garminId: `${i}`, durationS }));
    expect(buildLibrary(acts, asOf)[0]?.medianDurationS).toBe(2700);
  });
});

describe('formatDuration and templateLabel', () => {
  it('keeps minutes at exactly 90 and switches to hours only above it', () => {
    expect(formatDuration(90 * 60)).toBe('90 min');
    expect(formatDuration(90 * 60 + 30)).toBe('1.5 h');
  });

  it('turns underscores in a family key into spaces', () => {
    expect(templateLabel(tpl({ family: 'open_water' }))).toBe('Easy open water · 45 min');
    expect(templateLabel(tpl({ family: 'swim' }))).toBe('Easy swim · 45 min');
  });

  it('rounds minutes to the nearest 5 and switches to hours above 90 min', () => {
    expect(formatDuration(2700)).toBe('45 min');
    expect(formatDuration(2480)).toBe('40 min');
    expect(formatDuration(7200)).toBe('2 h');
  });

  it('builds a readable label', () => {
    const base = buildLibrary([row({}), row({ garminId: '2' })], '2030-06-30')[0];
    expect(templateLabel(base)).toBe('Easy run · 45 min');
    expect(
      templateLabel({
        ...base,
        bucket: 'long',
        family: 'ride',
        intensity: 'hard',
        medianDurationS: 7200,
      })
    ).toBe('Long hard ride · 2 h');
    expect(templateLabel({ ...base, bucket: 'short', family: 'run', medianDurationS: 1500 })).toBe(
      'Short easy run · 25 min'
    );
    expect(templateLabel({ ...base, family: 'other', medianDurationS: 1800 })).toBe(
      'Easy other · 30 min'
    );
  });

  it('gives a Mobility label to the mobility family', () => {
    expect(templateLabel({ ...tpl(), family: 'mobility', medianDurationS: 1800 })).toBe(
      'Easy mobility · 30 min'
    );
  });

  it('adds the TE label when two templates would share a label', () => {
    const a = tpl({ key: 'run|easy|medium|AEROBIC_BASE', teLabel: 'AEROBIC_BASE' });
    const b = tpl({ key: 'run|easy|medium|RECOVERY', teLabel: 'RECOVERY' });
    const labels = templateLabels([a, b]);
    expect(labels.get(a.key)).toBe('Easy run · 45 min (aerobic base)');
    expect(labels.get(b.key)).toBe('Easy run · 45 min (recovery)');
  });

  it('numbers duplicates when TE labels are also missing or equal', () => {
    const a = tpl({ key: 'run|easy|medium|-', teLabel: null });
    const b = tpl({ key: 'run|easy|medium|-#2', teLabel: null });
    expect([...templateLabels([a, b]).values()]).toEqual([
      'Easy run · 45 min',
      'Easy run · 45 min #2',
    ]);
  });

  it('leaves unique labels untouched', () => {
    const a = tpl({ key: 'run|easy|medium|AEROBIC_BASE', teLabel: 'AEROBIC_BASE' });
    expect(templateLabels([a]).get(a.key)).toBe('Easy run · 45 min');
  });
});

/** Synthetic template with the fields `templateLabel` reads. */
function tpl(over: Partial<Template> = {}): Template {
  return {
    key: 'run|easy|medium|-',
    family: 'run',
    intensity: 'easy',
    bucket: 'medium',
    teLabel: null,
    count: 2,
    lastDone: '2030-01-10',
    medianDurationS: 2700,
    medianDistanceM: null,
    medianAvgHr: null,
    medianTrainingLoad: null,
    sampleActivityIds: [],
    ...over,
  };
}

describe('pinned thresholds', () => {
  it('matches the documented values in docs/plans', () => {
    expect(CLASSIFY_CONFIG).toEqual({
      zones: { hardShare: 0.2, moderateShare: 0.3 },
      te: { hardAnaerobic: 2.0, hardAerobic: 4.0, moderateAerobic: 3.0 },
      bucketMinutes: { shortBelow: 30, longAbove: 75 },
    });
  });
});
