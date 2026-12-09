/** @jest-environment node */
jest.mock('server-only', () => ({}));

import {
  WeatherFetchError,
  fetchForecast,
  forecastUrl,
  parseForecast,
  WEATHER_HOST,
} from '../client';

// Synthetic data only. Values are invented; the shape follows the Open-Meteo daily block.
const LOC = { lat: 50.4, lon: 30.5, label: 'Home' };
const DAILY = {
  time: ['2030-03-10', '2030-03-11'],
  temperature_2m_max: [12.5, 9],
  temperature_2m_min: [3, -1],
  precipitation_sum: [0, 2.4],
  precipitation_probability_max: [5, 80],
  wind_speed_10m_max: [14, 33],
};
const BODY = { timezone: 'Europe/Kyiv', daily: DAILY };
const okResponse = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('allowlisted host', () => {
  it('is exactly the Open-Meteo forecast host', () => {
    expect(WEATHER_HOST).toBe('api.open-meteo.com');
  });
});

describe('forecastUrl', () => {
  it('sends the coordinates and the fixed daily variables, with a 2-day, auto-timezone forecast', () => {
    const url = new URL(forecastUrl(LOC));
    expect(url.protocol).toBe('https:');
    expect(url.pathname).toBe('/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('50.4');
    expect(url.searchParams.get('longitude')).toBe('30.5');
    expect(url.searchParams.get('daily')).toBe(
      'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max'
    );
    expect(url.searchParams.get('forecast_days')).toBe('2');
    expect(url.searchParams.get('timezone')).toBe('auto');
  });
});

describe('location range', () => {
  const fetchImpl = () => jest.fn(async () => okResponse(BODY));

  it.each([
    [{ lat: 90, lon: 0 }],
    [{ lat: -90, lon: 0 }],
    [{ lat: 0, lon: 180 }],
    [{ lat: 0, lon: -180 }],
  ])('accepts the inclusive bounds %j', async (bounds) => {
    const f = fetchImpl();
    await expect(fetchForecast({ ...LOC, ...bounds }, f)).resolves.toBeDefined();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ lat: 90.5, lon: 0 }, 'lat'],
    [{ lat: -90.5, lon: 0 }, 'lat'],
    [{ lat: NaN, lon: 0 }, 'lat'],
    [{ lat: 0, lon: 180.5 }, 'lon'],
    [{ lat: 0, lon: -180.5 }, 'lon'],
    [{ lat: 0, lon: Infinity }, 'lon'],
  ])('rejects %j with the field name only, before any request', async (bad, field) => {
    const f = fetchImpl();
    const err = await fetchForecast({ ...LOC, ...bad }, f).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WeatherFetchError);
    expect((err as Error).message).toBe(field);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('forecast body validation', () => {
  it('names the missing or non-object daily block', () => {
    expect(() => parseForecast(null)).toThrow(new WeatherFetchError('daily block missing'));
    expect(() => parseForecast({ daily: 'x' })).toThrow(
      new WeatherFetchError('daily block missing')
    );
  });

  it.each([
    'temperature_2m_max',
    'temperature_2m_min',
    'precipitation_sum',
    'precipitation_probability_max',
    'wind_speed_10m_max',
  ])('a non-list %s is rejected by name', (field) => {
    expect(() => parseForecast({ daily: { ...DAILY, [field]: 'nope' } })).toThrow(
      new WeatherFetchError(`${field} is not a list of numbers`)
    );
  });

  it('rejects an infinite number in a numeric list', () => {
    expect(() => parseForecast({ daily: { ...DAILY, wind_speed_10m_max: [Infinity, 1] } })).toThrow(
      'wind_speed_10m_max is not a list of numbers'
    );
  });

  it('rejects a value that is neither a list nor iterable, with the field message', () => {
    expect(() => parseForecast({ daily: { ...DAILY, wind_speed_10m_max: 5 } })).toThrow(
      'wind_speed_10m_max is not a list of numbers'
    );
    expect(() => parseForecast({ daily: { ...DAILY, wind_speed_10m_max: {} } })).toThrow(
      'wind_speed_10m_max is not a list of numbers'
    );
    expect(() => parseForecast({ daily: { ...DAILY, time: 5 } })).toThrow(
      'daily.time is not a list of days'
    );
    expect(() => parseForecast({ daily: { ...DAILY, time: null } })).toThrow(
      'daily.time is not a list of days'
    );
  });

  it('rejects a non-list day list with its own message', () => {
    expect(() => parseForecast({ daily: { ...DAILY, time: '2030-03-10' } })).toThrow(
      new WeatherFetchError('daily.time is not a list of days')
    );
  });

  it.each([
    ['a prefix before the date', 'x2030-03-10'],
    ['a suffix after the date', '2030-03-10x'],
    ['a date with a time', '2030-03-10T00:00'],
    ['a short year', '30-03-10'],
    ['an empty string', ''],
  ])('rejects a day that has %s', (_label, day) => {
    expect(() => parseForecast({ daily: { ...DAILY, time: [day, '2030-03-11'] } })).toThrow(
      'daily.time is not a list of days'
    );
  });

  it('a day list entry that is not a string is rejected', () => {
    expect(() => parseForecast({ daily: { ...DAILY, time: [20300310, '2030-03-11'] } })).toThrow(
      'daily.time is not a list of days'
    );
  });

  it('names the length mismatch', () => {
    expect(() => parseForecast({ daily: { ...DAILY, precipitation_sum: [1] } })).toThrow(
      new WeatherFetchError('daily arrays differ in length')
    );
    expect(() =>
      parseForecast({ daily: { ...DAILY, precipitation_probability_max: [1, 2, 3] } })
    ).toThrow('daily arrays differ in length');
  });

  it('accepts an empty forecast with no days', () => {
    const empty = Object.fromEntries(Object.keys(DAILY).map((k) => [k, []]));
    expect(parseForecast({ daily: empty })).toEqual([]);
  });
});

describe('timezone', () => {
  it('returns the place timezone from a valid IANA name', async () => {
    const out = await fetchForecast(
      LOC,
      jest.fn(async () => okResponse(BODY))
    );
    expect(out.timezone).toBe('Europe/Kyiv');
  });

  it.each([
    ['not a string', { timezone: 3, daily: DAILY }],
    ['an unknown zone', { timezone: 'Not/AZone', daily: DAILY }],
    ['missing', { daily: DAILY }],
  ])('rejects a body with %s timezone', async (_label, body) => {
    await expect(
      fetchForecast(
        LOC,
        jest.fn(async () => okResponse(body))
      )
    ).rejects.toThrow(new WeatherFetchError('timezone missing'));
  });
});

describe('fetch', () => {
  it('passes the forecast URL and a timeout signal to the fetcher', async () => {
    const signal = new AbortController().signal;
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(signal);
    try {
      const fetchImpl = jest.fn(async () => okResponse(BODY));
      await fetchForecast(LOC, fetchImpl);
      expect(timeout).toHaveBeenCalledWith(5_000);
      const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { signal: AbortSignal }];
      expect(url.startsWith(`https://${WEATHER_HOST}/v1/forecast?`)).toBe(true);
      expect(init.signal).toBe(signal);
    } finally {
      timeout.mockRestore();
    }
  });

  it('reports a provider error with the status and no body text', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 429 }) as unknown as Response);
    await expect(fetchForecast(LOC, fetchImpl)).rejects.toThrow(
      new WeatherFetchError('provider returned 429')
    );
  });

  it('reports a body that is not JSON', async () => {
    const fetchImpl = jest.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('unexpected token');
          },
        }) as unknown as Response
    );
    await expect(fetchForecast(LOC, fetchImpl)).rejects.toThrow(
      new WeatherFetchError('response is not JSON')
    );
  });

  it('reports a network failure without the underlying text', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error('ECONNRESET 50.4,30.5');
    });
    const err = await fetchForecast(LOC, fetchImpl).catch((e: unknown) => e);
    expect((err as Error).message).toBe('request failed or timed out');
  });
});
