/**
 * Weather location types shared with the browser. No imports: this file runs in the browser, so it
 * must not pull in server modules.
 */

/** One geocoding match as the You screen shows it. Browser-safe: shared by the server client and the UI. */
export type Place = { label: string; region: string; lat: number; lon: number };
