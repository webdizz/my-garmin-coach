import 'server-only';
import type { WeatherLocation } from '@/db/repos/settings';

/** The only host weather is ever fetched from. Checked before every request. */
export const WEATHER_HOST = 'api.open-meteo.com';
const FORECAST_PATH = '/v1/forecast';
/** Hard limit on one forecast request. Weather is optional, so a slow provider must not hold up the page. */
const WEATHER_TIMEOUT_MS = 5_000;

/** One forecast day as the app stores it. Values are in metric units. */
export interface ForecastDay {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipMm: number;
  precipProbPct: number;
  windMaxKph: number;
}

export class WeatherFetchError extends Error {}

type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** Raises when the stored location is outside the valid coordinate range. */
function assertLocation(loc: WeatherLocation): void {
  if (!Number.isFinite(loc.lat) || loc.lat < -90 || loc.lat > 90)
    throw new WeatherFetchError('lat');
  if (!Number.isFinite(loc.lon) || loc.lon < -180 || loc.lon > 180)
    throw new WeatherFetchError('lon');
}

/** Builds the forecast URL. Only the allowlisted host can be reached. */
export function forecastUrl(loc: WeatherLocation): string {
  const url = new URL(`https://${WEATHER_HOST}${FORECAST_PATH}`);
  url.searchParams.set('latitude', String(loc.lat));
  url.searchParams.set('longitude', String(loc.lon));
  url.searchParams.set(
    'daily',
    'temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max'
  );
  url.searchParams.set('forecast_days', '2');
  url.searchParams.set('timezone', 'auto');
  // Stryker disable next-line ConditionalExpression,StringLiteral: the host is set from a constant above, so this guard cannot fire; kept as defence in depth
  if (url.host !== WEATHER_HOST) throw new WeatherFetchError('host not allowed');
  return url.toString();
}

function numberArray(value: unknown, field: string): number[] {
  if (!Array.isArray(value)) throw new WeatherFetchError(`${field} is not a list of numbers`);
  const out: number[] = [];
  for (const v of value as unknown[]) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new WeatherFetchError(`${field} is not a list of numbers`);
    }
    out.push(v);
  }
  return out;
}

function dayArray(value: unknown): string[] {
  if (!Array.isArray(value)) throw new WeatherFetchError('daily.time is not a list of days');
  const out: string[] = [];
  for (const v of value as unknown[]) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      throw new WeatherFetchError('daily.time is not a list of days');
    }
    out.push(v);
  }
  return out;
}

/** The daily block as Open-Meteo names it. Each field is checked before use. */
interface DailyBlock {
  time?: unknown;
  temperature_2m_max?: unknown;
  temperature_2m_min?: unknown;
  precipitation_sum?: unknown;
  precipitation_probability_max?: unknown;
  wind_speed_10m_max?: unknown;
}

/** Parses the Open-Meteo daily block. Rejects anything missing, mismatched or non-finite. Never echoes values. */
export function parseForecast(body: unknown): ForecastDay[] {
  const daily = (body as { daily?: DailyBlock } | null)?.daily;
  if (!daily || typeof daily !== 'object') throw new WeatherFetchError('daily block missing');
  const dates = dayArray(daily.time);
  const tmax = numberArray(daily.temperature_2m_max, 'temperature_2m_max');
  const tmin = numberArray(daily.temperature_2m_min, 'temperature_2m_min');
  const precip = numberArray(daily.precipitation_sum, 'precipitation_sum');
  const prob = numberArray(daily.precipitation_probability_max, 'precipitation_probability_max');
  const wind = numberArray(daily.wind_speed_10m_max, 'wind_speed_10m_max');
  const n = dates.length;
  if ([tmax, tmin, precip, prob, wind].some((a) => a.length !== n)) {
    throw new WeatherFetchError('daily arrays differ in length');
  }
  return dates.map((date, i) => ({
    date,
    tempMinC: tmin[i],
    tempMaxC: tmax[i],
    precipMm: precip[i],
    precipProbPct: prob[i],
    windMaxKph: wind[i],
  }));
}

function isIanaZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The forecast place's IANA timezone, which `timezone=auto` makes the day keys follow. */
function parseTimezone(body: unknown): string {
  const tz = (body as { timezone?: unknown } | null)?.timezone;
  if (typeof tz !== 'string' || !isIanaZone(tz)) throw new WeatherFetchError('timezone missing');
  return tz;
}

/** Fetches today and tomorrow for a location, with the place's timezone. Throws `WeatherFetchError` on any failure. */
export async function fetchForecast(
  loc: WeatherLocation,
  fetchImpl: FetchLike = fetch
): Promise<{ days: ForecastDay[]; timezone: string }> {
  assertLocation(loc);
  const signal = AbortSignal.timeout(WEATHER_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(forecastUrl(loc), { signal });
  } catch {
    throw new WeatherFetchError('request failed or timed out');
  }
  if (!res.ok) throw new WeatherFetchError(`provider returned ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new WeatherFetchError('response is not JSON');
  }
  return { days: parseForecast(body), timezone: parseTimezone(body) };
}
