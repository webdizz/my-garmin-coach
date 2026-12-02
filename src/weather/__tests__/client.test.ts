/** @jest-environment node */
jest.mock('server-only', () => ({}));

import {
  WeatherFetchError,
  fetchForecast,
  forecastUrl,
  parseForecast,
  WEATHER_HOST,
} from '../client';
import { refreshWeather } from '../refresh';
import { createTestDb } from '@/db/testing';
import { settingsRepo } from '@/db/repos/settings';
import { weatherDayRepo } from '@/db/repos/weather-day';

const LOC = { lat: 50.4, lon: 30.5, label: 'Home' };
// Synthetic payload shaped like the live Open-Meteo daily block (checked once, values invented).
const BODY = {
  timezone: 'Europe/Kyiv',
  daily: {
    time: ['2030-03-10', '2030-03-11'],
    temperature_2m_max: [12.5, 9],
    temperature_2m_min: [3, -1],
    precipitation_sum: [0, 2.4],
    precipitation_probability_max: [5, 80],
    wind_speed_10m_max: [14, 33],
  },
};
const okResponse = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('forecastUrl', () => {
  it('builds a URL on the allowlisted host only', () => {
    expect(new URL(forecastUrl(LOC)).host).toBe(WEATHER_HOST);
    expect(forecastUrl(LOC)).toContain('forecast_days=2');
    expect(forecastUrl(LOC)).toContain('timezone=auto');
  });
});

describe('parseForecast', () => {
  it('maps the daily block to forecast days', () => {
    const days = parseForecast(BODY);
    expect(days).toHaveLength(2);
    expect(days[1]).toEqual({
      date: '2030-03-11',
      tempMinC: -1,
      tempMaxC: 9,
      precipMm: 2.4,
      precipProbPct: 80,
      windMaxKph: 33,
    });
  });

  it('rejects a missing daily block, mismatched lengths, bad dates and non-finite values', () => {
    expect(() => parseForecast({})).toThrow(WeatherFetchError);
    expect(() => parseForecast({ daily: { ...BODY.daily, temperature_2m_max: [1] } })).toThrow(
      WeatherFetchError
    );
    expect(() => parseForecast({ daily: { ...BODY.daily, time: ['x', 'y'] } })).toThrow(
      WeatherFetchError
    );
    expect(() => parseForecast({ daily: { ...BODY.daily, precipitation_sum: [NaN, 1] } })).toThrow(
      WeatherFetchError
    );
  });
});

describe('fetchForecast', () => {
  it('returns parsed days on success', async () => {
    const fetchImpl = jest.fn(async () => okResponse(BODY));
    const out = await fetchForecast(LOC, fetchImpl);
    expect(out.days).toHaveLength(2);
    expect(out.timezone).toBe('Europe/Kyiv');
  });

  it('non-200 raises with the status only', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 503 }) as unknown as Response);
    await expect(fetchForecast(LOC, fetchImpl)).rejects.toThrow('provider returned 503');
  });

  it('a network failure or timeout raises without the cause text', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error('secret-ish detail 50.4,30.5');
    });
    await expect(fetchForecast(LOC, fetchImpl)).rejects.toThrow('request failed or timed out');
  });

  it('non-JSON body raises', async () => {
    const fetchImpl = jest.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('bad');
          },
        }) as unknown as Response
    );
    await expect(fetchForecast(LOC, fetchImpl)).rejects.toThrow('response is not JSON');
  });

  it('rejects out-of-range coordinates before any request', async () => {
    const fetchImpl = jest.fn(async () => okResponse(BODY));
    await expect(fetchForecast({ ...LOC, lat: 91 }, fetchImpl)).rejects.toThrow(WeatherFetchError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('refreshWeather', () => {
  it('no location is a no-op', async () => {
    const db = await createTestDb();
    const fetchImpl = jest.fn(async () => okResponse(BODY));
    expect(await refreshWeather(db, new Date(), fetchImpl)).toEqual({ status: 'skipped' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('stores the place timezone with the days', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', LOC);
    await refreshWeather(
      db,
      new Date('2030-03-10T08:00:00Z'),
      jest.fn(async () => okResponse(BODY))
    );
    expect(await settingsRepo(db).get('weather.timezone')).toBe('Europe/Kyiv');
  });

  it('stores nothing when the place changed while the request was in flight', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', LOC);
    const fetchImpl = jest.fn(async () => {
      await settingsRepo(db).set('weather.location', { ...LOC, lat: 10, lon: 10 });
      return okResponse(BODY);
    });
    expect(await refreshWeather(db, new Date(), fetchImpl)).toEqual({ status: 'skipped' });
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-11')).toEqual([]);
  });

  it('stores today and tomorrow, and a second fetch replaces the same day', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', LOC);
    const fetchImpl = jest.fn(async () => okResponse(BODY));
    expect(await refreshWeather(db, new Date('2030-03-10T08:00:00Z'), fetchImpl)).toEqual({
      status: 'stored',
      days: 2,
    });
    const changed = { ...BODY, daily: { ...BODY.daily, precipitation_sum: [7, 2.4] } };
    await refreshWeather(
      db,
      new Date('2030-03-10T17:00:00Z'),
      jest.fn(async () => okResponse(changed))
    );
    const rows = await weatherDayRepo(db).range('2030-03-10', '2030-03-11');
    expect(rows).toHaveLength(2);
    expect(rows[0].precipMm).toBe(7);
  });
});
