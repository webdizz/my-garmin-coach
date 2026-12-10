/**
 * Form-side parsing for the weather location. No imports: this file runs in the browser, so it must
 * not pull in server modules. Accepts a decimal comma (Portuguese locale) as well as a point.
 */

/** Parses one typed coordinate. Blank, non-numeric or out of range gives `null`. */
function parseCoordinateField(text: string, max: number): number | null {
  const s = text.trim().replace(',', '.');
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Math.abs(n) <= max ? n : null;
}

export type LocationFields = { label: string; lat: string; lon: string };

export type LocationFieldsResult =
  | { ok: true; location: null }
  | { ok: true; location: { label: string; lat: number; lon: number } }
  | { ok: false; error: string };

/** Turns the three form fields into a location. All three blank means "clear". Partial input is an error. */
export function locationFromFields(f: LocationFields): LocationFieldsResult {
  const label = f.label.trim();
  if (label === '' && f.lat.trim() === '' && f.lon.trim() === '') {
    return { ok: true, location: null };
  }
  const lat = parseCoordinateField(f.lat, 90);
  if (lat === null) return { ok: false, error: 'Latitude must be a number from -90 to 90.' };
  const lon = parseCoordinateField(f.lon, 180);
  if (lon === null) return { ok: false, error: 'Longitude must be a number from -180 to 180.' };
  if (label === '') return { ok: false, error: 'Enter a place name, or clear all three fields.' };
  return { ok: true, location: { label, lat, lon } };
}

/** One geocoding match as the You screen shows it. Browser-safe: shared by the server client and the UI. */
export type Place = { label: string; region: string; lat: number; lon: number };
