/** @jest-environment node */
jest.mock('server-only', () => ({}));

// Synthetic data only: invented places and forecast values.
import { InputError } from '@/db/input-error';
import { createTestDb } from '@/db/testing';
import { settingsRepo } from '@/db/repos/settings';
import { weatherDayRepo } from '@/db/repos/weather-day';
import { locationFromFields } from '../input';
import { parseWeatherLocation } from '../location';
import { saveWeatherLocation } from '../store';
import { refreshWeather } from '../refresh';

const at = (lat: string, lon = '30') => locationFromFields({ label: 'Home', lat, lon });

describe('form coordinate parsing', () => {
  it('accepts the inclusive bounds and rejects just beyond them', () => {
    expect(at('90', '180').ok).toBe(true);
    expect(at('-90', '-180').ok).toBe(true);
    expect(at('90.0001', '0').ok).toBe(false);
    expect(at('0', '180.0001').ok).toBe(false);
  });

  it('takes a signed number and rejects text around it', () => {
    expect(at('+50.5')).toEqual({ ok: true, location: { label: 'Home', lat: 50.5, lon: 30 } });
    expect(at('x50').ok).toBe(false);
    expect(at('50x').ok).toBe(false);
    expect(at('5 0').ok).toBe(false);
    expect(at('50.').ok).toBe(false);
  });

  it('accepts only a whole number of degrees or a decimal, never scientific or hex notation', () => {
    expect(at('1e1').ok).toBe(false);
    expect(at('0x10').ok).toBe(false);
    expect(at('1.5.5').ok).toBe(false);
  });

  it('a single blank coordinate with a place name is an error, never a clear', () => {
    expect(locationFromFields({ label: '', lat: '50', lon: '' }).ok).toBe(false);
    expect(locationFromFields({ label: '', lat: '', lon: '30' }).ok).toBe(false);
    expect(locationFromFields({ label: 'Home', lat: '', lon: '' }).ok).toBe(false);
  });

  it('treats whitespace-only fields as blank for the clear check', () => {
    expect(locationFromFields({ label: '  ', lat: '   ', lon: ' ' })).toEqual({
      ok: true,
      location: null,
    });
  });

  it('names the failing coordinate in the message', () => {
    expect(at('91')).toEqual({ ok: false, error: 'Latitude must be a number from -90 to 90.' });
    expect(at('0', '181')).toEqual({
      ok: false,
      error: 'Longitude must be a number from -180 to 180.',
    });
  });

  it('asks for a place name when the coordinates are given without one', () => {
    expect(locationFromFields({ label: '  ', lat: '50', lon: '30' })).toEqual({
      ok: false,
      error: 'Enter a place name, or clear all three fields.',
    });
  });
});

describe('server location parsing', () => {
  it('accepts the inclusive coordinate bounds', () => {
    expect(parseWeatherLocation({ lat: 90, lon: -180, label: 'Pole' })).toEqual({
      lat: 90,
      lon: -180,
      label: 'Pole',
    });
    expect(parseWeatherLocation({ lat: -90, lon: 180, label: 'Antimeridian' })).toEqual({
      lat: -90,
      lon: 180,
      label: 'Antimeridian',
    });
  });

  it('names the coordinate field only, with the allowed range', () => {
    expect(() => parseWeatherLocation({ lat: 90.5, lon: 0, label: 'x' })).toThrow(
      new InputError('lat must be a number from -90 to 90')
    );
    expect(() => parseWeatherLocation({ lat: 0, lon: -180.5, label: 'x' })).toThrow(
      new InputError('lon must be a number from -180 to 180')
    );
  });

  it('rejects a non-object location with its own message', () => {
    expect(() => parseWeatherLocation(5)).toThrow(
      new InputError('location must be an object or null')
    );
    expect(() => parseWeatherLocation(undefined)).toThrow(InputError);
  });

  it('keeps a label of exactly 60 characters and rejects 61', () => {
    const sixty = 'a'.repeat(60);
    expect(parseWeatherLocation({ lat: 0, lon: 0, label: sixty })?.label).toBe(sixty);
    expect(() => parseWeatherLocation({ lat: 0, lon: 0, label: `${sixty}b` })).toThrow(
      new InputError('label must be 1 to 60 characters')
    );
  });
});

describe('saveWeatherLocation: what counts as the same spot', () => {
  const HOME = { lat: 50.4, lon: 30.5, label: 'Home' };
  const day = {
    date: '2030-03-10',
    tempMinC: 4,
    tempMaxC: 14,
    precipMm: 0,
    precipProbPct: 20,
    windMaxKph: 18,
    fetchedAt: new Date(),
  };

  async function seeded() {
    const db = await createTestDb();
    await saveWeatherLocation(db, HOME);
    await weatherDayRepo(db).upsert([day]);
    await settingsRepo(db).set('weather.timezone', 'Europe/Kyiv');
    return db;
  }

  it('a move that keeps the longitude but changes the latitude clears the old forecast', async () => {
    const db = await seeded();
    await saveWeatherLocation(db, { ...HOME, lat: 41.9 });
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toEqual([]);
    expect(await settingsRepo(db).get('weather.timezone')).toBeUndefined();
  });

  it('a move that keeps the latitude but changes the longitude clears the old forecast', async () => {
    const db = await seeded();
    await saveWeatherLocation(db, { ...HOME, lon: 12.5 });
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toEqual([]);
  });

  it('saving the first location (nothing stored yet) clears nothing it has not stored', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.timezone', 'Europe/Kyiv');
    await saveWeatherLocation(db, HOME);
    expect(await settingsRepo(db).get('weather.timezone')).toBeUndefined();
    expect(await settingsRepo(db).get('weather.location')).toEqual(HOME);
  });
});

describe('refreshWeather: place changed in flight', () => {
  const HOME = { lat: 50.4, lon: 30.5, label: 'Home' };
  const BODY = {
    timezone: 'Europe/Kyiv',
    daily: {
      time: ['2030-03-10'],
      temperature_2m_max: [12],
      temperature_2m_min: [3],
      precipitation_sum: [0],
      precipitation_probability_max: [5],
      wind_speed_10m_max: [14],
    },
  };
  const okResponse = () =>
    ({ ok: true, status: 200, json: async () => BODY }) as unknown as Response;

  it('skips when only the longitude changed while the request was in flight', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', HOME);
    const fetchImpl = jest.fn(async () => {
      await settingsRepo(db).set('weather.location', { ...HOME, lon: 12 });
      return okResponse();
    });
    expect(await refreshWeather(db, new Date('2030-03-10T08:00:00Z'), fetchImpl)).toEqual({
      status: 'skipped',
    });
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toEqual([]);
  });

  it('stores when the place is unchanged after the request', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', HOME);
    const out = await refreshWeather(
      db,
      new Date('2030-03-10T08:00:00Z'),
      jest.fn(async () => okResponse())
    );
    expect(out).toEqual({ status: 'stored', days: 1 });
  });
});
