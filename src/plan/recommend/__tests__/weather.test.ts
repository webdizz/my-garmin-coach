import type { Template } from '../../library/library';
import type { Ceiling } from '../ceiling';
import type { ExploreEntry } from '../explore';
import { todayOptions, weatherPlan } from '../options';
import { classifyDay, WEATHER_CONFIG, type DayWeather, type WeatherContext } from '../weather';

const LIMITS = { noRain: true, minC: 3, maxC: 28 };
const TODAY = '2030-03-10';
const TOMORROW = '2030-03-11';
const dry = (date: string, over: Partial<DayWeather> = {}): DayWeather => ({
  date,
  tempMinC: 10,
  tempMaxC: 18,
  precipMm: 0,
  precipProbPct: 5,
  windMaxKph: 12,
  ...over,
});

describe('classifyDay boundaries', () => {
  it('rain: mm at the threshold is wet, just below is dry', () => {
    expect(classifyDay(dry(TODAY, { precipMm: WEATHER_CONFIG.wetMm }), LIMITS).kind).toBe('wet');
    expect(classifyDay(dry(TODAY, { precipMm: WEATHER_CONFIG.wetMm - 0.1 }), LIMITS).kind).toBe(
      'dry'
    );
  });

  it('rain: probability at the threshold is wet, just below is dry', () => {
    expect(classifyDay(dry(TODAY, { precipProbPct: WEATHER_CONFIG.wetProbPct }), LIMITS).kind).toBe(
      'wet'
    );
    expect(
      classifyDay(dry(TODAY, { precipProbPct: WEATHER_CONFIG.wetProbPct - 1 }), LIMITS).kind
    ).toBe('dry');
  });

  it('rain ignored when noRain is off', () => {
    const v = classifyDay(dry(TODAY, { precipMm: 10 }), { ...LIMITS, noRain: false });
    expect(v.kind).toBe('dry');
  });

  it('heat: strictly above maxC is extreme, equal is dry', () => {
    expect(classifyDay(dry(TODAY, { tempMaxC: 28 }), LIMITS).kind).toBe('dry');
    expect(classifyDay(dry(TODAY, { tempMaxC: 28.1 }), LIMITS).kind).toBe('extreme');
  });

  it('cold: strictly below minC is extreme, equal is dry', () => {
    expect(classifyDay(dry(TODAY, { tempMinC: 3 }), LIMITS).kind).toBe('dry');
    expect(classifyDay(dry(TODAY, { tempMinC: 2.9 }), LIMITS).kind).toBe('extreme');
  });

  it('wind: at the threshold is extreme, just below is dry', () => {
    expect(classifyDay(dry(TODAY, { windMaxKph: WEATHER_CONFIG.windKph }), LIMITS).kind).toBe(
      'extreme'
    );
    expect(classifyDay(dry(TODAY, { windMaxKph: WEATHER_CONFIG.windKph - 0.1 }), LIMITS).kind).toBe(
      'dry'
    );
  });

  it('evidence carries the numbers behind each applied rule', () => {
    const v = classifyDay(dry(TODAY, { precipMm: 4, precipProbPct: 80 }), LIMITS);
    expect(v.evidence.map((e) => [e.metric, e.value])).toEqual([
      ['precip_mm', 4],
      ['precip_prob', 80],
    ]);
    expect(v.causes.length).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    const d = dry(TODAY, { precipMm: 2 });
    expect(classifyDay(d, LIMITS)).toEqual(classifyDay(d, LIMITS));
  });
});

const ceil = (max: Ceiling['max'] = 'hard'): Ceiling => ({
  max,
  maxDurationS: null,
  causes: [],
  reasons: [],
  alert: false,
  impactFlush: false,
});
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
const LIBRARY: Template[] = [
  tpl({ key: 'run|moderate', family: 'run', intensity: 'moderate' }),
  tpl({ key: 'run|hard', family: 'run', intensity: 'hard' }),
  tpl({ key: 'strength|hard', family: 'strength', intensity: 'hard' }),
  tpl({ key: 'strength|easy', family: 'strength', intensity: 'easy' }),
  tpl({ key: 'mobility|easy', family: 'mobility', intensity: 'easy' }),
];
const base = {
  library: LIBRARY,
  explore: EXPLORE,
  today: TODAY,
  ceiling: ceil('hard'),
  trainingSlots: [],
  recentActivities: [],
};
const ids = (o: ReturnType<typeof todayOptions>) => o.map((x) => x.id);
const wet = (date: string) => dry(date, { precipMm: 5, precipProbPct: 90 });

describe('weatherPlan', () => {
  it('no weather, or a dry today with no wet tomorrow, changes nothing', () => {
    expect(weatherPlan(undefined)).toBeNull();
    expect(weatherPlan({ today: null, tomorrow: wet(TOMORROW), limits: LIMITS })).toBeNull();
    expect(weatherPlan({ today: dry(TODAY), tomorrow: dry(TOMORROW), limits: LIMITS })).toBeNull();
  });

  it('wet today prefers indoor, dry today before wet tomorrow prefers outdoor', () => {
    expect(weatherPlan({ today: wet(TODAY), tomorrow: null, limits: LIMITS })?.prefer).toBe(
      'indoor'
    );
    expect(
      weatherPlan({ today: dry(TODAY), tomorrow: wet(TOMORROW), limits: LIMITS })?.prefer
    ).toBe('outdoor');
  });
});

describe('todayOptions with weather', () => {
  it('missing forecast gives exactly the same output as no weather field', () => {
    const without = todayOptions({ ...base, library: LIBRARY });
    const withNull = todayOptions({
      ...base,
      library: LIBRARY,
      weather: { today: null, tomorrow: null, limits: LIMITS },
    });
    expect(withNull).toEqual(without);
  });

  it('wet today: indoor options come first and carry the stay-in reason and evidence', () => {
    const w: WeatherContext = { today: wet(TODAY), tomorrow: null, limits: LIMITS };
    const out = todayOptions({ ...base, weather: w });
    const library = out.filter((o) => o.source === 'library');
    expect(library.slice(0, 2).every((o) => ['strength', 'mobility'].includes(o.family))).toBe(
      true
    );
    expect(library[0].reason).toContain('stay in');
    expect(library[0].evidence.some((e) => e.metric === 'precip_mm')).toBe(true);
  });

  it('wet today: an outdoor option is ranked below an indoor one and says so', () => {
    const small: Template[] = [
      tpl({ key: 'run|easy', family: 'run', intensity: 'easy' }),
      tpl({ key: 'mobility|easy', family: 'mobility', intensity: 'easy' }),
    ];
    const w: WeatherContext = { today: wet(TODAY), tomorrow: null, limits: LIMITS };
    const library = todayOptions({ ...base, library: small, weather: w }).filter(
      (o) => o.source === 'library'
    );
    expect(library.map((o) => o.id)).toEqual(['mobility|easy', 'run|easy']);
    expect(library[1].reason).toContain('Outdoor, ranked lower.');
  });

  it('dry today before wet tomorrow: the hardest outdoor option the ceiling allows comes first', () => {
    const w: WeatherContext = { today: dry(TODAY), tomorrow: wet(TOMORROW), limits: LIMITS };
    const out = todayOptions({ ...base, ceiling: ceil('hard'), weather: w });
    const library = out.filter((o) => o.source === 'library');
    expect(library[0].id).toBe('run|hard');
    expect(library[0].reason).toContain('good day for outdoor work');
  });

  it('weather never raises the ceiling: nothing above the ceiling is offered', () => {
    const w: WeatherContext = { today: dry(TODAY), tomorrow: wet(TOMORROW), limits: LIMITS };
    const out = todayOptions({ ...base, ceiling: ceil('moderate'), weather: w });
    expect(out.filter((o) => o.source === 'library').map((o) => o.intensity)).not.toContain('hard');
  });

  it('is deterministic for the same input', () => {
    const w: WeatherContext = { today: wet(TODAY), tomorrow: null, limits: LIMITS };
    expect(ids(todayOptions({ ...base, weather: w }))).toEqual(
      ids(todayOptions({ ...base, weather: w }))
    );
  });
});
