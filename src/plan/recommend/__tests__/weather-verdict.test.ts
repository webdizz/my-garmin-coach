import { classifyDay, type DayWeather } from '../weather';

// Synthetic forecast days only. Pins the exact causes and evidence each weather rule writes.
const DAY = '2030-03-10';
const LIMITS = { noRain: true, minC: 3, maxC: 28 };
const dry = (over: Partial<DayWeather> = {}): DayWeather => ({
  date: DAY,
  tempMinC: 10,
  tempMaxC: 18,
  precipMm: 0,
  precipProbPct: 5,
  windMaxKph: 12,
  ...over,
});

describe('classifyDay verdict text', () => {
  it('a wet day names the rain and carries both rain numbers with units', () => {
    expect(classifyDay(dry({ precipMm: 4, precipProbPct: 80 }), LIMITS)).toEqual({
      kind: 'wet',
      causes: ['rain 4 mm, 80% chance'],
      evidence: [
        { metric: 'precip_mm', from: DAY, to: DAY, value: 4, unit: 'mm', n: 1 },
        { metric: 'precip_prob', from: DAY, to: DAY, value: 80, unit: '%', n: 1 },
      ],
    });
  });

  it('a heat day names the heat and carries only the max-temperature evidence', () => {
    expect(classifyDay(dry({ tempMaxC: 30.5 }), LIMITS)).toEqual({
      kind: 'extreme',
      causes: ['heat up to 30.5 °C'],
      evidence: [{ metric: 'temp_max', from: DAY, to: DAY, value: 30.5, unit: '°C', n: 1 }],
    });
  });

  it('a cold day names the cold and carries only the min-temperature evidence', () => {
    expect(classifyDay(dry({ tempMinC: 1 }), LIMITS)).toEqual({
      kind: 'extreme',
      causes: ['cold down to 1 °C'],
      evidence: [{ metric: 'temp_min', from: DAY, to: DAY, value: 1, unit: '°C', n: 1 }],
    });
  });

  it('a windy day names the wind and carries only the wind evidence', () => {
    expect(classifyDay(dry({ windMaxKph: 45 }), LIMITS)).toEqual({
      kind: 'extreme',
      causes: ['wind up to 45 km/h'],
      evidence: [{ metric: 'wind_max', from: DAY, to: DAY, value: 45, unit: 'km/h', n: 1 }],
    });
  });

  it('heat and wind together give both causes and both evidence rows, in order', () => {
    const v = classifyDay(dry({ tempMaxC: 31, windMaxKph: 50 }), LIMITS);
    expect(v.kind).toBe('extreme');
    expect(v.causes).toEqual(['heat up to 31 °C', 'wind up to 50 km/h']);
    expect(v.evidence.map((e) => e.metric)).toEqual(['temp_max', 'wind_max']);
  });

  it('a day with no rule applied is dry with no causes or evidence', () => {
    expect(classifyDay(dry(), LIMITS)).toEqual({ kind: 'dry', causes: [], evidence: [] });
  });
});
