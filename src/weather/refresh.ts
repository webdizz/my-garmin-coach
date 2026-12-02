import 'server-only';
import type { Db } from '../db/client';
import { settingsRepo } from '../db/repos/settings';
import { weatherDayRepo } from '../db/repos/weather-day';
import { fetchForecast, WeatherFetchError } from './client';

/**
 * Loads the stored location, fetches the forecast and stores today and tomorrow.
 * No location = no-op (returns `skipped`). Failures throw `WeatherFetchError` with no payload in the message.
 */
export async function refreshWeather(
  db: Db,
  now: Date,
  fetchImpl?: Parameters<typeof fetchForecast>[1]
): Promise<{ status: 'skipped' } | { status: 'stored'; days: number }> {
  const settings = settingsRepo(db);
  const loc = await settings.get('weather.location');
  if (!loc) return { status: 'skipped' };
  const { days, timezone } = await fetchForecast(loc, fetchImpl);
  // The place may have changed while the request was in flight. Never store the old place's days.
  const current = await settings.get('weather.location');
  if (current?.lat !== loc.lat || current.lon !== loc.lon) return { status: 'skipped' };
  await weatherDayRepo(db).upsert(days.map((d) => ({ ...d, fetchedAt: now })));
  await settings.set('weather.timezone', timezone);
  return { status: 'stored', days: days.length };
}

export { WeatherFetchError };
