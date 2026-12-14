import { eq } from 'drizzle-orm';
import type { Db } from '../client';
import { settings } from '../schema';
import type { WeatherLimits } from './plan-rules';

/** Known settings and their value types. Extend as screens need new keys. */
export interface SettingsMap {
  units: 'metric' | 'imperial';
  'sync.hour': number;
  /** Garmin personal API key expiry (YYYY-MM-DD), typed in from the Garmin web UI. */
  'garmin.keyExpiresOn': string;
  /** Free-text context about the owner, stored for a future assistant consumer (none reads it yet). Unset = none. Personal data: never logged. */
  'you.context': string;
  /** Weather limits the plan judges slots against (GC-30). Unset = no judgement (`ok` null). */
  'weather.limits': WeatherLimits;
  /** Where the daily forecast is fetched for (GC-15). Unset = weather is off. Personal data: never logged. */
  'weather.location': WeatherLocation;
  /** IANA timezone of the forecast place, as Open-Meteo reports it. Its days are local to this zone. */
  'weather.timezone': string;
}

export interface WeatherLocation {
  lat: number;
  lon: number;
  label: string;
}

export type SettingKey = keyof SettingsMap;

export function settingsRepo(db: Db) {
  return {
    async get<K extends SettingKey>(key: K): Promise<SettingsMap[K] | undefined> {
      const row = (await db.select().from(settings).where(eq(settings.key, key))).at(0);
      return row?.value as SettingsMap[K] | undefined;
    },

    async set<K extends SettingKey>(key: K, value: SettingsMap[K]): Promise<void> {
      await db
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
    },

    async delete(key: SettingKey): Promise<void> {
      await db.delete(settings).where(eq(settings.key, key));
    },
  };
}
