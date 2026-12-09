/** @jest-environment node */
// Synthetic data only. Every endpoint path, the token timing and the Retry-After parsing are pinned here.
import {
  createGarminClient,
  formatDay,
  GarminApiError,
  GarminKeyInvalidError,
  type FetchLike,
} from '../client';

const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** Every data call answers `{}`; the token call answers a JWT-like string. Records the request. */
function recordingFetch(data: () => Response = () => json({})) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith(TOKEN_PATH)) return new Response('jwt-token');
    return data();
  };
  return { fetch, calls };
}

const pathOf = (url: string) => new URL(url).pathname + new URL(url).search;
const from = new Date(2026, 0, 1);
const to = new Date(2026, 0, 7);
const day = new Date(2026, 0, 3);

describe('endpoint paths', () => {
  it('requests each endpoint at its verified path and query', async () => {
    const { fetch, calls } = recordingFetch();
    const client = createGarminClient({ apiKey: 'k', fetch });

    await client.hrvDay(day);
    await client.hrvRange(from, to);
    await client.heartRateZones();
    await client.bodyBatteryRange(from, to);
    await client.stressRange(from, to);
    await client.fitnessAge(day);
    await client.vo2MaxRange(from, to);

    expect(calls.filter((c) => !c.url.endsWith(TOKEN_PATH)).map((c) => pathOf(c.url))).toEqual([
      '/hrv-service/hrv/2026-01-03',
      '/hrv-service/hrv/daily/2026-01-01/2026-01-07',
      '/biometric-service/heartRateZones/v2',
      '/wellness-service/wellness/bodyBattery/reports/daily?startDate=2026-01-01&endDate=2026-01-07',
      '/usersummary-service/stats/stress/daily/2026-01-01/2026-01-07',
      '/fitnessage-service/fitnessage/v2/2026-01-03',
      '/metrics-service/metrics/maxmet/daily/2026-01-01/2026-01-07',
    ]);
  });

  it('sends the API key only to the token exchange, as an ApiKey header, with POST', async () => {
    const { fetch, calls } = recordingFetch();
    await createGarminClient({ apiKey: 'k', fetch }).heartRateZones();
    const token = calls.find((c) => c.url.endsWith(TOKEN_PATH));
    expect(token?.init?.method).toBe('POST');
    expect(token?.init?.headers).toEqual({ Authorization: 'ApiKey k' });
    const data = calls.find((c) => !c.url.endsWith(TOKEN_PATH));
    expect(data?.init?.headers).toEqual({ Authorization: 'Bearer jwt-token' });
  });
});

describe('formatDay padding', () => {
  it('pads a year below 1000 to four digits', () => {
    const d = new Date(2026, 0, 5);
    d.setFullYear(50);
    expect(formatDay(d)).toBe('0050-01-05');
  });
});

describe('error type', () => {
  it('carries the status and path in a fixed message, and names its class', () => {
    const err = new GarminApiError(500, '/x');
    expect(err.message).toBe('Garmin API 500 for /x');
    expect(err.name).toBe('GarminApiError');
    expect(err.status).toBe(500);
    expect(err.path).toBe('/x');
  });

  it('a rejected key names its own class and is a 401 API error', () => {
    const err = new GarminKeyInvalidError('/token');
    expect(err.name).toBe('GarminKeyInvalidError');
    expect(err.status).toBe(401);
    expect(err.message).toBe('Garmin API 401 for /token');
  });
});

describe('token lifetime', () => {
  it('reuses the token until 23 h 50 min, then re-exchanges (10 min safety margin)', async () => {
    let t = 0;
    const { fetch, calls } = recordingFetch();
    const client = createGarminClient({ apiKey: 'k', fetch, now: () => t });

    await client.heartRateZones();
    t = 23 * HOUR + 50 * MIN - 1;
    await client.heartRateZones();
    expect(calls.filter((c) => c.url.endsWith(TOKEN_PATH))).toHaveLength(1);

    t = 23 * HOUR + 50 * MIN;
    await client.heartRateZones();
    expect(calls.filter((c) => c.url.endsWith(TOKEN_PATH))).toHaveLength(2);
  });

  it('a token exchange that fails with a status and a body is an error, not a token', async () => {
    const calls: string[] = [];
    const fetch: FetchLike = async (url) => {
      calls.push(url);
      if (url.endsWith(TOKEN_PATH)) return new Response('jwt-looking-text', { status: 503 });
      return json({});
    };
    const client = createGarminClient({ apiKey: 'k', fetch });
    const err = await client.heartRateZones().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GarminApiError);
    expect((err as GarminApiError).status).toBe(503);
    expect(calls.every((u) => u.endsWith(TOKEN_PATH))).toBe(true);
  });
});

describe('Retry-After on a 429', () => {
  const rateLimited = async (retryAfter: string | null, nowMs = Date.UTC(2026, 0, 1)) => {
    const headers: Record<string, string> =
      retryAfter === null ? {} : { 'Retry-After': retryAfter };
    const { fetch } = recordingFetch(() => new Response('', { status: 429, headers }));
    const client = createGarminClient({ apiKey: 'k', fetch, now: () => nowMs });
    const err = await client.heartRateZones().catch((e: unknown) => e);
    return (err as GarminApiError).retryAfterMs;
  };

  it('reads delta-seconds, including zero and fractions', async () => {
    expect(await rateLimited('2')).toBe(2000);
    expect(await rateLimited('0')).toBe(0);
    expect(await rateLimited('2.5')).toBe(2500);
  });

  it('is absent when the header is missing or is text that is neither seconds nor a date', async () => {
    expect(await rateLimited(null)).toBeUndefined();
    expect(await rateLimited('soon')).toBeUndefined();
  });

  it('never gives a negative wait for a negative number of seconds', async () => {
    expect(await rateLimited('-1')).toBe(0);
  });

  it('reads an HTTP date as the wait from now, never negative', async () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    expect(await rateLimited('Thu, 01 Jan 2026 00:00:10 GMT', now)).toBe(10_000);
    expect(await rateLimited('Thu, 01 Jan 2026 00:00:00 GMT', now + 5_000)).toBe(0);
  });
});
