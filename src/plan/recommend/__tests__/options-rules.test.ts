import type { Template } from '../../library/library';
import type { Ceiling } from '../ceiling';
import type { ExploreEntry } from '../explore';
import { slotSecondsOn, todayOptions, type TodayOptionsInput } from '../options';
import type { DayWeather, WeatherContext } from '../weather';

// Synthetic plan inputs only. Pins the ranking boundaries, reason wording and evidence rows.
const TODAY = '2030-03-10'; // a Sunday
const TOMORROW = '2030-03-11';
const YESTERDAY = '2030-03-09';
const LIMITS = { noRain: true, minC: 3, maxC: 28 };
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
const day = (date: string, over: Partial<DayWeather> = {}): DayWeather => ({
  date,
  tempMinC: 10,
  tempMaxC: 18,
  precipMm: 0,
  precipProbPct: 5,
  windMaxKph: 12,
  ...over,
});
const WET = day(TODAY, {
  precipMm: 20,
  precipProbPct: 90,
  tempMinC: 8,
  tempMaxC: 12,
  windMaxKph: 20,
});
const base: TodayOptionsInput = {
  library: [],
  ceiling: ceil('hard'),
  explore: EXPLORE,
  today: TODAY,
  trainingSlots: [],
  recentActivities: [],
};
const libraryIds = (input: TodayOptionsInput): string[] =>
  todayOptions(input)
    .filter((o) => o.source === 'library')
    .map((o) => o.id);

describe('library ranking boundaries', () => {
  it('a template that exactly fills today’s slot counts as fitting it', () => {
    const slots = [{ weekday: 7, start: '10:00', end: '10:30', active: true }];
    const lib = [
      tpl({ key: 'z', family: 'walk', medianDurationS: 1800, lastDone: '2030-03-01' }),
      tpl({ key: 'a', family: 'ride', medianDurationS: 1801, lastDone: '2030-03-01' }),
    ];
    expect(
      libraryIds({ ...base, library: lib, ceiling: ceil('easy'), trainingSlots: slots })
    ).toEqual(['z', 'a']);
  });

  it('without weather, families are ordered by least recently done only', () => {
    const lib = [
      tpl({ key: 'o', family: 'run', lastDone: '2030-03-05' }),
      tpl({ key: 'i', family: 'strength', lastDone: '2029-01-01' }),
    ];
    expect(libraryIds({ ...base, library: lib, ceiling: ceil('easy') })).toEqual(['i', 'o']);
  });

  it('a wet today puts indoor families first even when they were done more recently', () => {
    const lib = [
      tpl({ key: 'r', family: 'run', lastDone: '2029-01-01' }),
      tpl({ key: 's', family: 'strength', lastDone: '2030-03-05' }),
    ];
    const weather: WeatherContext = { today: WET, tomorrow: null, limits: LIMITS };
    expect(libraryIds({ ...base, library: lib, ceiling: ceil('easy'), weather })).toEqual([
      's',
      'r',
    ]);
  });

  it('a dry today before a wet tomorrow puts outdoor families first', () => {
    const lib = [
      tpl({ key: 'i', family: 'strength', lastDone: '2029-01-01' }),
      tpl({ key: 'o', family: 'run', lastDone: '2030-03-05' }),
    ];
    const weather: WeatherContext = {
      today: day(TODAY),
      tomorrow: day(TOMORROW, { precipMm: 20, precipProbPct: 90 }),
      limits: LIMITS,
    };
    expect(libraryIds({ ...base, library: lib, ceiling: ceil('easy'), weather })[0]).toBe('o');
  });

  it('the template closest below the ceiling comes first, not the one furthest below', () => {
    const lib = [
      tpl({ key: 'e', intensity: 'easy', family: 'walk', lastDone: '2029-01-01' }),
      tpl({ key: 'm', intensity: 'moderate', family: 'ride', lastDone: '2030-03-05' }),
    ];
    expect(libraryIds({ ...base, library: lib, ceiling: ceil('hard') })[0]).toBe('m');
  });

  it('an impact flush removes running templates and keeps the rest', () => {
    const lib = [
      tpl({ key: 'r', family: 'run', lastDone: '2029-01-01' }),
      tpl({ key: 'w', family: 'walk', lastDone: '2030-03-05' }),
    ];
    expect(
      libraryIds({ ...base, library: lib, ceiling: ceil('easy', { impactFlush: true }) })
    ).toEqual(['w']);
    expect(libraryIds({ ...base, library: lib, ceiling: ceil('easy') })).toEqual(['r', 'w']);
  });
});

describe('library option content', () => {
  it('states the count, last day and ceiling in the reason, with evidence rows in order', () => {
    const cause = {
      metric: 'days_since_hard_session',
      from: '2030-03-08',
      to: TODAY,
      value: 2,
      unit: 'days',
      n: 1,
    };
    const lib = [
      tpl({ key: 'w', family: 'walk', count: 3, lastDone: '2030-03-01', medianDurationS: 1800 }),
    ];
    const option = todayOptions({
      ...base,
      library: lib,
      ceiling: ceil('easy', { reasons: [cause] }),
    }).find((o) => o.source === 'library');
    expect(option).toMatchObject({
      id: 'w',
      source: 'library',
      family: 'walk',
      label: 'Easy walk · 30 min',
      intensity: 'easy',
      durationS: 1800,
      reason: 'Done 3 times in the last year, last on 2030-03-01. Fits the easy ceiling.',
    });
    expect(option?.evidence).toEqual([
      {
        metric: 'library_sessions',
        from: '2030-03-01',
        to: '2030-03-01',
        value: 3,
        unit: 'sessions',
        n: 3,
      },
      {
        metric: 'median_duration',
        from: '2030-03-01',
        to: '2030-03-01',
        value: 30,
        unit: 'min',
        n: 3,
      },
      cause,
    ]);
  });

  it('a wet day ranks a swim template as indoor (GC-54)', () => {
    const lib = [
      tpl({ key: 'r', family: 'run', lastDone: '2029-01-01' }),
      tpl({ key: 'sw', family: 'swim', lastDone: '2029-01-02' }),
    ];
    const weather: WeatherContext = { today: WET, tomorrow: null, limits: LIMITS };
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('easy'), weather });
    const first = opts.find((o) => o.source === 'library');
    expect(first?.family).toBe('swim');
    expect(first?.reason).toContain('Indoor option.');
  });

  it('a wet today adds the stay-in note with indoor and outdoor wording, and the rain evidence', () => {
    const lib = [
      tpl({ key: 'w', family: 'walk', lastDone: '2029-01-01' }),
      tpl({ key: 's', family: 'strength', lastDone: '2029-01-02' }),
    ];
    const headline = 'Raining or likely rain today (rain 20 mm, 90% chance), stay in.';
    const weather: WeatherContext = { today: WET, tomorrow: null, limits: LIMITS };
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('easy'), weather });
    const walk = opts.find((o) => o.id === 'w');
    const strength = opts.find((o) => o.id === 's');
    expect(walk?.reason).toBe(
      `Done 3 times in the last year, last on 2029-01-01. Fits the easy ceiling. ${headline} Outdoor, ranked lower.`
    );
    expect(strength?.reason).toBe(
      `Done 3 times in the last year, last on 2029-01-02. Fits the easy ceiling. ${headline} Indoor option.`
    );
    expect(walk?.evidence).toEqual(
      expect.arrayContaining([
        { metric: 'precip_mm', from: TODAY, to: TODAY, value: 20, unit: 'mm', n: 1 },
        { metric: 'precip_prob', from: TODAY, to: TODAY, value: 90, unit: '%', n: 1 },
      ])
    );
  });

  it('a dry today before a wet tomorrow tags outdoor families only', () => {
    const lib = [
      tpl({ key: 'w', family: 'walk', lastDone: '2029-01-01' }),
      tpl({ key: 's', family: 'strength', lastDone: '2029-01-02' }),
    ];
    const weather: WeatherContext = {
      today: day(TODAY),
      tomorrow: day(TOMORROW, { precipMm: 20, precipProbPct: 90 }),
      limits: LIMITS,
    };
    const opts = todayOptions({ ...base, library: lib, ceiling: ceil('easy'), weather });
    expect(opts.find((o) => o.id === 'w')?.reason).toBe(
      'Done 3 times in the last year, last on 2029-01-01. Fits the easy ceiling. Dry today, wet tomorrow (rain 20 mm, 90% chance): good day for outdoor work.'
    );
    expect(opts.find((o) => o.id === 's')?.reason).toBe(
      'Done 3 times in the last year, last on 2029-01-02. Fits the easy ceiling.'
    );
  });

  it('a dry today with dry tomorrow leaves the reasons plain', () => {
    const lib = [tpl({ key: 'w', family: 'walk' })];
    const weather: WeatherContext = { today: day(TODAY), tomorrow: day(TOMORROW), limits: LIMITS };
    const w = todayOptions({ ...base, library: lib, ceiling: ceil('easy'), weather }).find(
      (o) => o.id === 'w'
    );
    expect(w?.reason).toBe(
      'Done 3 times in the last year, last on 2030-03-01. Fits the easy ceiling.'
    );
  });
});

describe('explore option weather wording', () => {
  const explore = (family: string, key = 'x'): ExploreEntry => ({
    ...EXPLORE,
    key,
    family,
    why: 'Why.',
  });

  it('an outdoor explore on a wet day says no indoor one fits, then gives the why', () => {
    const weather: WeatherContext = { today: WET, tomorrow: null, limits: LIMITS };
    const opt = todayOptions({ ...base, explore: explore('run'), weather }).find(
      (o) => o.source === 'explore'
    );
    expect(opt?.reason).toBe(
      'Raining or likely rain today (rain 20 mm, 90% chance), stay in. No indoor explore session fits your ceiling. Why.'
    );
    expect(opt?.evidence).toEqual(
      expect.arrayContaining([expect.objectContaining({ metric: 'precip_mm', value: 20 })])
    );
  });

  it('an indoor explore on a wet day gets the indoor note', () => {
    const weather: WeatherContext = { today: WET, tomorrow: null, limits: LIMITS };
    const opt = todayOptions({ ...base, explore: explore('mobility'), weather }).find(
      (o) => o.source === 'explore'
    );
    expect(opt?.reason).toBe(
      'Raining or likely rain today (rain 20 mm, 90% chance), stay in. Indoor option. Why.'
    );
  });

  it('an extreme heat day names extreme weather rather than rain', () => {
    const hot = day(TODAY, { tempMaxC: 31 });
    const weather: WeatherContext = { today: hot, tomorrow: null, limits: LIMITS };
    const opt = todayOptions({ ...base, explore: explore('run'), weather }).find(
      (o) => o.source === 'explore'
    );
    expect(opt?.reason).toBe(
      'Extreme weather today (heat up to 31 °C), stay in. No indoor explore session fits your ceiling. Why.'
    );
  });

  it('a dry day before wet weather gives an outdoor explore the headline and no note for indoor', () => {
    const weather: WeatherContext = {
      today: day(TODAY),
      tomorrow: day(TOMORROW, { precipMm: 20, precipProbPct: 90 }),
      limits: LIMITS,
    };
    const outdoor = todayOptions({ ...base, explore: explore('run'), weather }).find(
      (o) => o.source === 'explore'
    );
    expect(outdoor?.reason).toBe(
      'Dry today, wet tomorrow (rain 20 mm, 90% chance): good day for outdoor work. Why.'
    );
    const indoor = todayOptions({ ...base, explore: explore('mobility'), weather }).find(
      (o) => o.source === 'explore'
    );
    expect(indoor?.reason).toBe('Why.');
  });

  it('the explore option carries its own fields and clamps its duration to the ceiling', () => {
    const opt = todayOptions({
      ...base,
      explore: explore('run', 'pick'),
      ceiling: ceil('easy', { maxDurationS: 900 }),
    }).find((o) => o.source === 'explore');
    expect(opt).toMatchObject({
      id: 'pick',
      family: 'run',
      label: 'Mobility flow',
      intensity: 'easy',
      durationS: 900,
      reason: 'Why.',
    });
  });
});

describe('rest option', () => {
  it('lists the ceiling causes in its reason and carries the ceiling reasons as evidence', () => {
    const cause = {
      metric: 'readiness_score',
      from: TODAY,
      to: TODAY,
      value: 40,
      unit: 'score',
      n: 1,
    };
    const rest = todayOptions({
      ...base,
      ceiling: ceil('easy', { causes: ['readiness take it easy'], reasons: [cause] }),
    }).find((o) => o.source === 'rest');
    expect(rest).toEqual({
      id: 'rest',
      source: 'rest',
      family: 'rest',
      label: 'Rest',
      intensity: 'rest',
      durationS: null,
      reason: "Rest is always an option. Today's limits: readiness take it easy.",
      evidence: [cause],
    });
  });

  it('is plainly offered when nothing limits the day', () => {
    const rest = todayOptions(base).find((o) => o.source === 'rest');
    expect(rest?.reason).toBe('Rest is always an option.');
  });
});

describe('slotSecondsOn', () => {
  it('measures the slot in seconds from its start and end times', () => {
    expect(slotSecondsOn(TODAY, [{ weekday: 7, start: '08:00', end: '09:00', active: true }])).toBe(
      3600
    );
    expect(slotSecondsOn(TODAY, [{ weekday: 7, start: '10:15', end: '10:45', active: true }])).toBe(
      1800
    );
  });

  it('gives zero for a slot that ends before it starts', () => {
    expect(slotSecondsOn(TODAY, [{ weekday: 7, start: '10:00', end: '09:00', active: true }])).toBe(
      0
    );
  });
});

describe('options weather and rest wording with several causes', () => {
  it('joins every extreme cause in the stay-in headline', () => {
    const hotAndWindy = day(TODAY, { tempMaxC: 31, windMaxKph: 50 });
    const weather: WeatherContext = { today: hotAndWindy, tomorrow: null, limits: LIMITS };
    const opt = todayOptions({
      ...base,
      explore: { ...EXPLORE, family: 'run', why: 'Why.' },
      weather,
    }).find((o) => o.source === 'explore');
    expect(opt?.reason).toBe(
      'Extreme weather today (heat up to 31 °C, wind up to 50 km/h), stay in. No indoor explore session fits your ceiling. Why.'
    );
  });

  it('joins every extreme cause in the dry-today headline for an extreme tomorrow', () => {
    const weather: WeatherContext = {
      today: day(TODAY),
      tomorrow: day(TOMORROW, { tempMaxC: 31, windMaxKph: 50 }),
      limits: LIMITS,
    };
    const lib = [tpl({ key: 'w', family: 'walk' })];
    const walk = todayOptions({ ...base, library: lib, ceiling: ceil('easy'), weather }).find(
      (o) => o.id === 'w'
    );
    expect(walk?.reason).toBe(
      'Done 3 times in the last year, last on 2030-03-01. Fits the easy ceiling. Dry today, extreme tomorrow (heat up to 31 °C, wind up to 50 km/h): good day for outdoor work.'
    );
  });

  it('lists every ceiling cause in the rest reason', () => {
    const rest = todayOptions({
      ...base,
      ceiling: ceil('easy', { causes: ['readiness take it easy', 'health watch signal'] }),
    }).find((o) => o.source === 'rest');
    expect(rest?.reason).toBe(
      "Rest is always an option. Today's limits: readiness take it easy, health watch signal."
    );
  });
});

describe('yesterday’s family matching', () => {
  it('ranks the same way whichever order the library arrives in', () => {
    const run = tpl({ key: 'run-a', family: 'run', lastDone: '2030-01-01' });
    const ride = tpl({ key: 'ride-a', family: 'ride', lastDone: '2030-02-01' });
    const recent = [{ family: 'run', intensity: 'easy' as const, date: YESTERDAY }];
    expect(
      libraryIds({ ...base, library: [run, ride], ceiling: ceil('easy'), recentActivities: recent })
    ).toEqual(['ride-a', 'run-a']);
    expect(
      libraryIds({ ...base, library: [ride, run], ceiling: ceil('easy'), recentActivities: recent })
    ).toEqual(['ride-a', 'run-a']);
  });

  it('ignores a recent session from another day when finding yesterday’s family', () => {
    const run = tpl({ key: 'run-a', family: 'run', lastDone: '2030-01-01' });
    const ride = tpl({ key: 'ride-a', family: 'ride', lastDone: '2030-02-01' });
    const older = [{ family: 'run', intensity: 'easy' as const, date: '2030-03-01' }];
    expect(
      libraryIds({ ...base, library: [run, ride], ceiling: ceil('easy'), recentActivities: older })
    ).toEqual(['run-a', 'ride-a']);
  });
});
