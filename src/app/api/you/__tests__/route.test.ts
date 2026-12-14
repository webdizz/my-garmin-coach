/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { youProfileRepo } from '@/db/repos/you-profile';
import { settingsRepo } from '@/db/repos/settings';
import { refreshWeather, WeatherFetchError } from '@/weather/refresh';
import { POST } from '../route';

const denied = jest.fn<Promise<Response | null>, [Request]>();
jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ requireSession: (r: Request) => denied(r) }));
const dbRef: { db?: Awaited<ReturnType<typeof createTestDb>> } = {};
function requireDb() {
  if (!dbRef.db) throw new Error('test DB not initialised');
  return dbRef.db;
}
jest.mock('@/db', () => ({ getDb: jest.fn(async () => dbRef.db) }));
jest.mock('@/weather/refresh', () => {
  class FakeWeatherFetchError extends Error {}
  return { refreshWeather: jest.fn(), WeatherFetchError: FakeWeatherFetchError };
});
const refreshMock = refreshWeather as jest.MockedFunction<typeof refreshWeather>;

const URL_ = 'http://localhost:3344/api/you';
const post = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: 'POST',
    headers: { host: 'localhost:3344', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/you POST', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    denied.mockResolvedValue(null);
    refreshMock.mockReset();
    refreshMock.mockResolvedValue({ status: 'skipped' });
    dbRef.db = await createTestDb();
  });

  it('refuses without a session, before touching the DB', async () => {
    denied.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
    const res = await POST(post({ action: 'feeling', feeling: 'ok' }));
    expect(res.status).toBe(401);
    expect(await youProfileRepo(requireDb()).activeNiggles()).toEqual([]);
  });

  it('refuses a cross-site origin with the forbidden body', async () => {
    const res = await POST(
      post({ action: 'feeling', feeling: 'ok' }, { origin: 'https://evil.example' })
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden' });
  });

  it('refuses an unparseable origin', async () => {
    expect(
      (await POST(post({ action: 'feeling', feeling: 'ok' }, { origin: 'null' }))).status
    ).toBe(403);
  });

  it('accepts a same-site origin', async () => {
    const res = await POST(
      post({ action: 'feeling', feeling: 'ok' }, { origin: 'http://localhost:3344' })
    );
    expect(res.status).toBe(200);
  });

  it('rejects a non-object body with the exact message', async () => {
    const req = new Request(URL_, {
      method: 'POST',
      headers: { host: 'localhost:3344' },
      body: '"str"',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'body must be a JSON object' });
    const empty = new Request(URL_, { method: 'POST', headers: { host: 'localhost:3344' } });
    const emptyRes = await POST(empty);
    expect(emptyRes.status).toBe(400);
    expect(await emptyRes.json()).toEqual({ error: 'body must be a JSON object' });
  });

  it('rejects an unknown action with the exact message', async () => {
    const res = await POST(post({ action: 'delete-everything' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unknown action' });
  });

  it('saves a feeling with the ok body and rejects an unknown one', async () => {
    const ok = await POST(post({ action: 'feeling', feeling: 'great' }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    const bad = await POST(post({ action: 'feeling', feeling: 'meh' }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/^feeling must be one of /);
  });

  it('adds a niggle with 201 and the ok body, and reports bad input by field name only', async () => {
    const added = await POST(post({ action: 'addNiggle', label: 'Calf' }));
    expect(added.status).toBe(201);
    expect(await added.json()).toEqual({ ok: true });
    const res = await POST(post({ action: 'addNiggle', label: '' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'label is required' });
  });

  it('resolves a niggle with the ok body, 404 with the not-found body, 400 when id is missing', async () => {
    await POST(post({ action: 'addNiggle', label: 'Calf' }));
    const [row] = await youProfileRepo(requireDb()).activeNiggles();
    const resolved = await POST(post({ action: 'resolveNiggle', id: row.id }));
    expect(resolved.status).toBe(200);
    expect(await resolved.json()).toEqual({ ok: true });
    const missing = await POST(post({ action: 'resolveNiggle', id: 'nope' }));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'not found' });
    const noId = await POST(post({ action: 'resolveNiggle' }));
    expect(noId.status).toBe(400);
    expect(await noId.json()).toEqual({ error: 'id is required' });
  });

  it('sets a goal with 201 and the ok body, and rejects a bad date', async () => {
    const res = await POST(post({ action: 'setGoal', event: 'Half', date: '2030-10-12' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    const bad = await POST(post({ action: 'setGoal', event: 'Half', date: '2030-13-01' }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'date is not a real date' });
  });

  it('saves and clears the Garmin key expiry date, and rejects a bad one', async () => {
    const settings = settingsRepo(requireDb());
    const saved = await POST(post({ action: 'setKeyExpiry', expiresOn: '2030-06-01' }));
    expect(saved.status).toBe(201);
    expect(await saved.json()).toEqual({ ok: true });
    expect(await settings.get('garmin.keyExpiresOn')).toBe('2030-06-01');
    expect((await POST(post({ action: 'setKeyExpiry', expiresOn: null }))).status).toBe(201);
    expect(await settings.get('garmin.keyExpiresOn')).toBeUndefined();
    const bad = await POST(post({ action: 'setKeyExpiry', expiresOn: '2030-02-30' }));
    expect(bad.status).toBe(400);
    expect(await settings.get('garmin.keyExpiresOn')).toBeUndefined();
  });

  describe('setContext', () => {
    const contextOf = async () => settingsRepo(requireDb()).get('you.context');

    it('saves the trimmed context with 201', async () => {
      const res = await POST(post({ action: 'setContext', context: '  Training for a half  ' }));
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ok: true });
      expect(await contextOf()).toBe('Training for a half');
    });

    it('replaces an earlier context on a second save', async () => {
      await POST(post({ action: 'setContext', context: 'first' }));
      await POST(post({ action: 'setContext', context: 'second' }));
      expect(await contextOf()).toBe('second');
    });

    it('clears the context when given an empty or whitespace-only string', async () => {
      await POST(post({ action: 'setContext', context: 'something' }));
      const res = await POST(post({ action: 'setContext', context: '   ' }));
      expect(res.status).toBe(201);
      expect(await contextOf()).toBeUndefined();
    });

    it('rejects a context over the length limit and stores nothing', async () => {
      const res = await POST(post({ action: 'setContext', context: 'x'.repeat(4001) }));
      expect(res.status).toBe(400);
      expect(await contextOf()).toBeUndefined();
    });

    it('rejects a missing, null or numeric context and stores nothing', async () => {
      for (const body of [
        { action: 'setContext' },
        { action: 'setContext', context: null },
        { action: 'setContext', context: 42 },
      ]) {
        const res = await POST(post(body));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'context must be a string' });
      }
      expect(await contextOf()).toBeUndefined();
    });

    it('does not echo the submitted text in the 400 body', async () => {
      const res = await POST(
        post({ action: 'setContext', context: 'PRIVATE-' + 'x'.repeat(4001) })
      );
      expect(res.status).toBe(400);
      expect(await res.text()).not.toContain('PRIVATE');
    });

    it('refuses without a session, before touching the DB', async () => {
      denied.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
      const res = await POST(post({ action: 'setContext', context: 'hello' }));
      expect(res.status).toBe(401);
      expect(await contextOf()).toBeUndefined();
    });

    it('refuses a cross-site origin with 403 and stores nothing', async () => {
      const res = await POST(
        post({ action: 'setContext', context: 'hello' }, { origin: 'https://evil.example' })
      );
      expect(res.status).toBe(403);
      expect(await contextOf()).toBeUndefined();
    });
  });

  describe('setWeatherLocation', () => {
    const here = { lat: 51.5, lon: -0.12, label: '  London  ' };

    it('saves the trimmed location and reports the refresh as skipped', async () => {
      const res = await POST(post({ action: 'setWeatherLocation', location: here }));
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ok: true, weather: 'skipped' });
      expect(await settingsRepo(requireDb()).get('weather.location')).toEqual({
        lat: 51.5,
        lon: -0.12,
        label: 'London',
      });
      expect(refreshMock).toHaveBeenCalledTimes(1);
    });

    it('reports a stored refresh', async () => {
      refreshMock.mockResolvedValue({ status: 'stored', days: 2 });
      const res = await POST(post({ action: 'setWeatherLocation', location: here }));
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ok: true, weather: 'stored' });
    });

    it('keeps the saved location and reports a failed refresh when the fetch fails', async () => {
      refreshMock.mockRejectedValue(new WeatherFetchError('upstream down'));
      const res = await POST(post({ action: 'setWeatherLocation', location: here }));
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ok: true, weather: 'failed' });
      expect(await settingsRepo(requireDb()).get('weather.location')).toMatchObject({
        lat: 51.5,
      });
    });

    it('rethrows a refresh error that is not a fetch failure', async () => {
      refreshMock.mockRejectedValue(new Error('db gone'));
      await expect(POST(post({ action: 'setWeatherLocation', location: here }))).rejects.toThrow(
        'db gone'
      );
    });

    it('clears the saved location when given null', async () => {
      await settingsRepo(requireDb()).set('weather.location', here);
      const res = await POST(post({ action: 'setWeatherLocation', location: null }));
      expect(res.status).toBe(201);
      expect(await settingsRepo(requireDb()).get('weather.location')).toBeUndefined();
    });

    it('rejects a location that is not an object or null, naming the field only', async () => {
      const res = await POST(post({ action: 'setWeatherLocation', location: 'Paris' }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'location must be an object or null' });
      expect(refreshMock).not.toHaveBeenCalled();
    });

    it('rejects an out-of-range coordinate with the exact message', async () => {
      const res = await POST(
        post({ action: 'setWeatherLocation', location: { ...here, lat: 91 } })
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'lat must be a number from -90 to 90' });
    });
  });
});
