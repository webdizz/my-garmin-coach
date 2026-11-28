import { DEFAULT_WEATHER_LIMITS, isStale, weatherOk } from '../repos/plan-rules';

// Synthetic values only.
const LIMITS = DEFAULT_WEATHER_LIMITS;
const NOW = new Date('2030-03-05T12:00:00Z');
const minutesBefore = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('weatherOk', () => {
  it('uses the mockup defaults', () => {
    expect(DEFAULT_WEATHER_LIMITS).toEqual({ noRain: true, minC: 3, maxC: 28 });
  });

  it('accepts the temperature limits themselves and rejects just outside them', () => {
    expect(weatherOk({ tempC: 3, precipMm: 0 }, LIMITS)).toBe(true);
    expect(weatherOk({ tempC: 28, precipMm: 0 }, LIMITS)).toBe(true);
    expect(weatherOk({ tempC: 2.9, precipMm: 0 }, LIMITS)).toBe(false);
    expect(weatherOk({ tempC: 28.1, precipMm: 0 }, LIMITS)).toBe(false);
  });

  it('treats any measured rain as a failure when noRain is set', () => {
    expect(weatherOk({ tempC: 15, precipMm: 0 }, LIMITS)).toBe(true);
    expect(weatherOk({ tempC: 15, precipMm: 0.1 }, LIMITS)).toBe(false);
  });

  it('ignores rain when noRain is off', () => {
    const open = { noRain: false, minC: 3, maxC: 28 };
    expect(weatherOk({ tempC: 15, precipMm: 5 }, open)).toBe(true);
  });

  it('judges only the fields that have a value', () => {
    expect(weatherOk({ tempC: null, precipMm: 0 }, LIMITS)).toBe(true);
    expect(weatherOk({ tempC: null, precipMm: 2 }, LIMITS)).toBe(false);
    expect(weatherOk({ tempC: 20, precipMm: null }, LIMITS)).toBe(true);
    expect(weatherOk({ tempC: 30, precipMm: null }, LIMITS)).toBe(false);
  });

  it('returns null when every needed field is null', () => {
    expect(weatherOk({ tempC: null, precipMm: null }, LIMITS)).toBeNull();
    const open = { noRain: false, minC: 3, maxC: 28 };
    expect(weatherOk({ tempC: null, precipMm: null }, open)).toBeNull();
  });
});

describe('isStale', () => {
  it('is fresh at 5h59m and stale at 6h01m', () => {
    expect(isStale(minutesBefore(5 * 60 + 59), NOW)).toBe(false);
    expect(isStale(minutesBefore(6 * 60 + 1), NOW)).toBe(true);
  });

  it('is still fresh at exactly 6 hours, and the hours can be changed', () => {
    expect(isStale(minutesBefore(6 * 60), NOW)).toBe(false);
    expect(isStale(minutesBefore(2 * 60 + 1), NOW, 2)).toBe(true);
  });
});
