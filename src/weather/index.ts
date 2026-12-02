import 'server-only';
import { getDb } from '../db';
import { weatherDayRepo } from '../db/repos/weather-day';
import { createScheduler } from '../sync/scheduler';
import { WeatherFetchError } from './client';
import { refreshWeather } from './refresh';
import { WEATHER_SLOTS } from './schedule';

/** Instrumentation and route handlers share the instance through globalThis, as in sync. */
const KEY = Symbol.for('garminconnect.weather');
type Shared = { started?: boolean };
const shared = (globalThis as Record<symbol, Shared | undefined>)[KEY] ?? {};
(globalThis as Record<symbol, Shared>)[KEY] = shared;

/**
 * Logs a failure without any forecast or location value. Fetch errors carry a field name or status
 * only; other errors are logged by class name.
 */
function describeWeatherError(err: unknown): string {
  if (err instanceof WeatherFetchError) return err.message;
  return err instanceof Error ? err.name : 'unknown error';
}

/** Starts the weather scheduler once per process. Independent of the Garmin key. */
export async function startWeatherScheduler(): Promise<void> {
  if (shared.started) return;
  shared.started = true;
  try {
    const db = await getDb();
    const days = weatherDayRepo(db);
    await createScheduler({
      slots: WEATHER_SLOTS,
      run: async () => {
        const out = await refreshWeather(db, new Date());
        if (out.status === 'stored') console.info(`[weather] stored ${out.days} forecast days`);
      },
      lastSuccessAt: async () => days.latestFetchedAt(),
      onError: (err) => {
        console.error(`[weather] forecast refresh failed: ${describeWeatherError(err)}`);
      },
      log: (m) => {
        console.info(`[weather] ${m}`);
      },
    }).start();
  } catch (err) {
    shared.started = false;
    throw err;
  }
}
