import 'server-only';
import type { Place } from './input';

/**
 * Place search through Open-Meteo geocoding (no key). The endpoint path and field names come from the
 * public docs and are UNVERIFIED against a live response (AGENTS.md): confirm before relying on them.
 */
export const GEOCODE_HOST = 'geocoding-api.open-meteo.com';
const SEARCH_PATH = '/v1/search';
const GEOCODE_TIMEOUT_MS = 5_000;
const LABEL_MAX = 60;

export class GeocodeError extends Error {}

type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** Builds the search URL. Only the allowlisted host can be reached. */
function searchUrl(query: string): string {
  const url = new URL(`https://${GEOCODE_HOST}${SEARCH_PATH}`);
  url.searchParams.set('name', query);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  // Stryker disable next-line ConditionalExpression,StringLiteral: host is a constant above; guard is defence in depth
  if (url.host !== GEOCODE_HOST) throw new GeocodeError('host not allowed');
  return url.toString();
}

function coordinate(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max
    ? value
    : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** One result, or null when it fails validation. */
function parsePlace(raw: unknown): Place | null {
  if (raw === null || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const label = text(r.name).slice(0, LABEL_MAX).trim();
  const lat = coordinate(r.latitude, 90);
  const lon = coordinate(r.longitude, 180);
  if (label === '' || lat === null || lon === null) return null;
  const region = [text(r.admin1), text(r.country)].filter((p) => p !== '').join(', ');
  return { label, region, lat, lon };
}

/** Parses the provider body. A malformed envelope rejects the response; bad single results are dropped. */
export function parsePlaces(body: unknown): Place[] {
  if (body === null || typeof body !== 'object')
    throw new GeocodeError('response is not an object');
  const results = (body as { results?: unknown }).results;
  if (results === undefined) return [];
  if (!Array.isArray(results)) throw new GeocodeError('results is not a list');
  return (results as unknown[]).flatMap((r) => parsePlace(r) ?? []);
}

/** Searches places by name. Throws `GeocodeError` on any failure; messages never echo the query or coordinates. */
export async function searchPlaces(query: string, fetchImpl: FetchLike = fetch): Promise<Place[]> {
  const signal = AbortSignal.timeout(GEOCODE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(searchUrl(query), { signal });
  } catch {
    throw new GeocodeError('request failed or timed out');
  }
  if (!res.ok) throw new GeocodeError(`provider returned ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new GeocodeError('response is not JSON');
  }
  return parsePlaces(body);
}
