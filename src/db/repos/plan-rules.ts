/**
 * Pure plan rules (GC-30): no database, no clock. The caller passes `now` and the limits.
 */

/** Weather limits a slot is judged against. Stored as the `weather.limits` setting. */
export interface WeatherLimits {
  /** When true, any measured precipitation fails the check. */
  noRain: boolean;
  /** Inclusive bounds, °C. */
  minC: number;
  maxC: number;
}

/** Mockup defaults (no rain, 3-28 °C). The source of truth for real limits is still open (GC-15). */
export const DEFAULT_WEATHER_LIMITS: WeatherLimits = { noRain: true, minC: 3, maxC: 28 };

/** The forecast fields that the limits judge. `null` = not reported. */
export interface ForecastReading {
  tempC: number | null;
  precipMm: number | null;
}

/**
 * True when every judged field that has a value is within the limits, false when any fails.
 * Null when no judged field has a value, so "unknown" is never reported as "ok".
 */
export function weatherOk(forecast: ForecastReading, limits: WeatherLimits): boolean | null {
  const checks: boolean[] = [];
  if (forecast.tempC !== null) {
    checks.push(forecast.tempC >= limits.minC && forecast.tempC <= limits.maxC);
  }
  if (limits.noRain && forecast.precipMm !== null) {
    checks.push(forecast.precipMm <= 0);
  }
  if (checks.length === 0) return null;
  return checks.every(Boolean);
}

const MS_PER_HOUR = 60 * 60 * 1000;

/** A forecast is stale when it is strictly older than `hours`. Exactly `hours` old is still fresh. */
export function isStale(fetchedAt: Date, now: Date, hours = 6): boolean {
  return now.getTime() - fetchedAt.getTime() > hours * MS_PER_HOUR;
}
