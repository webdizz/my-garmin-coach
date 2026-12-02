/** @jest-environment node */
jest.mock('server-only', () => ({}));

import { createTestDb } from '@/db/testing';
import { settingsRepo } from '@/db/repos/settings';
import { weatherDayRepo } from '@/db/repos/weather-day';
import { saveWeatherLocation } from '../store';

const HOME = { lat: 50.4, lon: 30.5, label: 'Home' };
const AWAY = { lat: 41.9, lon: 12.5, label: 'Away' };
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

describe('saveWeatherLocation', () => {
  it('clearing the location removes the forecast and the timezone (bug 1)', async () => {
    const db = await seeded();
    await saveWeatherLocation(db, null);
    expect(await settingsRepo(db).get('weather.location')).toBeUndefined();
    expect(await settingsRepo(db).get('weather.timezone')).toBeUndefined();
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toEqual([]);
  });

  it('moving to another place removes the old place forecast before any refresh', async () => {
    const db = await seeded();
    await saveWeatherLocation(db, AWAY);
    expect(await settingsRepo(db).get('weather.location')).toEqual(AWAY);
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toEqual([]);
  });

  it('a label-only change keeps the forecast for the same coordinates', async () => {
    const db = await seeded();
    await saveWeatherLocation(db, { ...HOME, label: 'Flat' });
    expect(await weatherDayRepo(db).range('2030-03-10', '2030-03-10')).toHaveLength(1);
  });
});
