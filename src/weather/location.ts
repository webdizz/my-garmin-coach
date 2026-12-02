import type { WeatherLocation } from '../db/repos/settings';
import { InputError } from '../db/input-error';

const LABEL_MAX = 60;

/**
 * Parses the location the You screen sends. `null` clears it. Throws `InputError` naming the
 * field only, never the value (coordinates are personal data).
 */
export function parseWeatherLocation(value: unknown): WeatherLocation | null {
  if (value === null) return null;
  if (typeof value !== 'object') throw new InputError('location must be an object or null');
  const v = value as { lat?: unknown; lon?: unknown; label?: unknown };
  return {
    lat: coordinate(v.lat, 90, 'lat'),
    lon: coordinate(v.lon, 180, 'lon'),
    label: label(v.label),
  };
}

function coordinate(value: unknown, max: number, field: 'lat' | 'lon'): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > max) {
    throw new InputError(`${field} must be a number from -${max} to ${max}`);
  }
  return value;
}

function label(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > LABEL_MAX) {
    throw new InputError(`label must be 1 to ${LABEL_MAX} characters`);
  }
  return value.trim();
}
