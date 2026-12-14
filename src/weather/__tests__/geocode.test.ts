/** @jest-environment node */
jest.mock('server-only', () => ({}));

import { GEOCODE_HOST, GeocodeError, parsePlaces, searchPlaces } from '../geocode';
import { parseWeatherLocation } from '../location';

// Synthetic payload shaped like Open-Meteo /v1/search (values invented).
const BODY = {
  results: [
    {
      name: 'Testville',
      latitude: 12.5,
      longitude: -45.25,
      admin1: 'Northshire',
      country: 'Examplia',
    },
    { name: 'Solo', latitude: 1, longitude: 2 },
  ],
};
const ok = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('searchPlaces', () => {
  it('requests the allowlisted host with the encoded query and returns typed places', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(ok(BODY));
    const places = await searchPlaces('a b&c', fetchImpl);
    const url = new URL(fetchImpl.mock.calls[0][0] as string);
    expect(url.host).toBe(GEOCODE_HOST);
    expect(url.pathname).toBe('/v1/search');
    expect(url.searchParams.get('name')).toBe('a b&c');
    expect(url.searchParams.get('count')).toBe('8');
    expect(url.searchParams.get('format')).toBe('json');
    expect(fetchImpl.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(places).toEqual([
      { label: 'Testville', region: 'Northshire, Examplia', lat: 12.5, lon: -45.25 },
      { label: 'Solo', region: '', lat: 1, lon: 2 },
    ]);
  });

  it('fails on a non-200 without echoing the query', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    const err = await searchPlaces('secretplace', fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeocodeError);
    expect((err as Error).message).not.toContain('secretplace');
  });

  it('fails when the request throws or times out', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error('secretplace boom'));
    const err = await searchPlaces('secretplace', fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeocodeError);
    expect((err as Error).message).not.toContain('secretplace');
  });

  it('fails when the body is not JSON', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('x');
      },
    });
    await expect(searchPlaces('x', fetchImpl)).rejects.toThrow('response is not JSON');
  });

  it('limits the request to 5 seconds', async () => {
    const spy = jest.spyOn(AbortSignal, 'timeout');
    await searchPlaces('x', jest.fn().mockResolvedValue(ok(BODY)));
    expect(spy).toHaveBeenCalledWith(5000);
    spy.mockRestore();
  });
});

describe('parsePlaces', () => {
  it('treats an absent results list as empty', () => {
    expect(parsePlaces({ generationtime_ms: 1 })).toEqual([]);
  });

  it('rejects a malformed envelope', () => {
    expect(() => parsePlaces(null)).toThrow(GeocodeError);
    expect(() => parsePlaces('x')).toThrow(GeocodeError);
    expect(() => parsePlaces({ results: 'nope' })).toThrow('results is not a list');
  });

  it('drops invalid single results and keeps valid ones', () => {
    const out = parsePlaces({
      results: [
        null,
        'x',
        { name: '', latitude: 1, longitude: 1 },
        { name: 'A', latitude: 91, longitude: 1 },
        { name: 'B', latitude: 1, longitude: 181 },
        { name: 'C', latitude: '1', longitude: 1 },
        { name: 'D', latitude: 1, longitude: NaN },
        { name: 'Edge', latitude: 90, longitude: -180 },
      ],
    });
    expect(out).toEqual([{ label: 'Edge', region: '', lat: 90, lon: -180 }]);
  });

  it('truncates long names to 60 chars without trailing space, and trims', () => {
    const name = `${'x'.repeat(59)} ${'y'.repeat(20)}`;
    const [p] = parsePlaces({ results: [{ name: `  ${name} `, latitude: 0, longitude: 0 }] });
    expect(p.label).toBe('x'.repeat(59));
    const [q] = parsePlaces({
      results: [{ name: 'z'.repeat(80), latitude: 0, longitude: 0, country: ' Land ' }],
    });
    expect(q.label).toHaveLength(60);
    expect(q.region).toBe('Land');
  });
});

describe('a tapped place becomes the saved weather location', () => {
  // The You screen sends { label, lat, lon } from a Place; the region is display only.
  it('keeps the label and coordinates the server accepts, and drops the region', () => {
    const [place] = parsePlaces(BODY);
    expect(parseWeatherLocation({ label: place.label, lat: place.lat, lon: place.lon })).toEqual({
      label: 'Testville',
      lat: 12.5,
      lon: -45.25,
    });
  });

  it('cuts a long provider name to a label the saved location accepts', () => {
    const [place] = parsePlaces({
      results: [{ name: 'x'.repeat(100), latitude: 1, longitude: 2 }],
    });
    const saved = parseWeatherLocation({ label: place.label, lat: place.lat, lon: place.lon });
    expect(saved?.label).toHaveLength(60);
  });
});
