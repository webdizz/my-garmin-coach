import type { Db } from '../db/client';
import { settingsRepo, type WeatherLocation } from '../db/repos/settings';
import { weatherDayRepo } from '../db/repos/weather-day';

/**
 * Saves the forecast location, or clears it with `null`. When the coordinates change or the location
 * is cleared, the stored days and timezone of the old place are removed first. A failed refresh
 * then leaves no weather rather than another place's weather. Re-saving the same coordinates (for
 * example a new label) keeps the forecast.
 */
export async function saveWeatherLocation(db: Db, location: WeatherLocation | null): Promise<void> {
  const settings = settingsRepo(db);
  const previous = await settings.get('weather.location');
  const sameSpot =
    previous !== undefined &&
    location !== null &&
    previous.lat === location.lat &&
    previous.lon === location.lon;
  if (!sameSpot) {
    await weatherDayRepo(db).clear();
    await settings.delete('weather.timezone');
  }
  if (location === null) await settings.delete('weather.location');
  else await settings.set('weather.location', location);
}
