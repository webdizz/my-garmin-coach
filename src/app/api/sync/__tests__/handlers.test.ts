/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { settingsRepo } from '@/db/repos/settings';
const denied = jest.fn<Promise<Response | null>, [Request]>();
const service = {
  isRunning: jest.fn(() => false),
  run: jest.fn(async () => null),
};

jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ requireSession: (r: Request) => denied(r) }));
const dbRef: { db?: unknown } = {};
jest.mock('@/db', () => ({ getDb: jest.fn(async () => dbRef.db) }));
jest.mock('@/sync', () => ({
  MAX_DAYS: 365,
  describeError: (e: unknown) => (e instanceof Error ? e.message : 'unknown'),
  getSyncService: jest.fn(async () => service),
  getSyncStatus: jest.fn(async () => ({ state: 'ok' })),
}));

const URL_ = 'http://localhost:3344/api/sync';
const post = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: 'POST',
    headers: { host: 'localhost:3344', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/sync handlers', () => {
  beforeEach(async () => {
    dbRef.db = await createTestDb();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    denied.mockResolvedValue(null);
    service.isRunning.mockReturnValue(false);
  });

  it('GET returns the sync status for a signed-in user', async () => {
    const { GET } = await import('../route');
    const res = await GET(new Request(URL_));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'ok' });
  });

  it('GET stops at the session guard', async () => {
    denied.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
    const { GET } = await import('../route');
    expect((await GET(new Request(URL_))).status).toBe(401);
  });

  it('POST returns 202 and leaves the window to the service when days is omitted', async () => {
    const { POST } = await import('../route');
    const res = await POST(post());
    expect(res.status).toBe(202);
    expect(service.run).toHaveBeenCalledWith('manual', {});
  });

  it('POST refuses a cross-site origin', async () => {
    const { POST } = await import('../route');
    const res = await POST(post(undefined, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(service.run).not.toHaveBeenCalled();
  });

  it('POST answers the forbidden body on a cross-site origin', async () => {
    const { POST } = await import('../route');
    const res = await POST(post(undefined, { origin: 'https://evil.example' }));
    expect(await res.json()).toEqual({ error: 'forbidden' });
  });

  it('POST refuses an unparseable origin', async () => {
    const { POST } = await import('../route');
    expect((await POST(post(undefined, { origin: 'null' }))).status).toBe(403);
  });

  it('POST accepts a same-site origin', async () => {
    const { POST } = await import('../route');
    const res = await POST(post(undefined, { origin: 'http://localhost:3344' }));
    expect(res.status).toBe(202);
  });

  it('POST rejects an out-of-range window with 400', async () => {
    const { POST } = await import('../route');
    expect((await POST(post({ days: 0 }))).status).toBe(400);
    expect((await POST(post({ days: 1.5 }))).status).toBe(400);
    expect((await POST(post({ days: 'x' }))).status).toBe(400);
    expect(service.run).not.toHaveBeenCalled();
  });

  it('POST names the allowed range in its 400 body', async () => {
    const { POST } = await import('../route');
    const res = await POST(post({ days: 0 }));
    expect(await res.json()).toEqual({ error: 'days must be an integer from 1 to 365' });
  });

  it('POST accepts the exact range bounds, 1 and 365, and refuses 366', async () => {
    const { POST } = await import('../route');
    expect((await POST(post({ days: 1 }))).status).toBe(202);
    expect((await POST(post({ days: 365 }))).status).toBe(202);
    const over = await POST(post({ days: 366 }));
    expect(over.status).toBe(400);
    expect(await over.json()).toEqual({ error: 'days must be an integer from 1 to 365' });
    expect(service.run).toHaveBeenCalledWith('manual', { days: 1 });
    expect(service.run).toHaveBeenCalledWith('manual', { days: 365 });
  });

  it('POST treats a non-object JSON body as no window, so the service picks', async () => {
    const { POST } = await import('../route');
    expect((await POST(post('soon'))).status).toBe(202);
    expect(service.run.mock.calls[0]).toStrictEqual(['manual', {}]);
  });

  it('POST accepts a valid window and passes exactly that window to the service', async () => {
    const { POST } = await import('../route');
    expect((await POST(post({ days: 7 }))).status).toBe(202);
    expect(service.run.mock.calls[0]).toStrictEqual(['manual', { days: 7 }]);
  });

  it('POST logs, but does not surface, a background pull that fails', async () => {
    service.run.mockRejectedValueOnce(new Error('garmin down'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const { POST } = await import('../route');
      const res = await POST(post({ days: 2 }));
      expect(res.status).toBe(202);
      await new Promise((resolve) => setImmediate(resolve));
      expect(spy).toHaveBeenCalledWith('[sync] manual pull failed:', 'garmin down');
    } finally {
      spy.mockRestore();
    }
  });

  it('POST returns 409 when a pull is already running', async () => {
    service.isRunning.mockReturnValue(true);
    const { POST } = await import('../route');
    expect((await POST(post())).status).toBe(409);
    expect(service.run).not.toHaveBeenCalled();
  });

  it('POST refuses with 409 keyExpired once the Garmin key date has passed', async () => {
    await settingsRepo(dbRef.db as Awaited<ReturnType<typeof createTestDb>>).set(
      'garmin.keyExpiresOn',
      '2000-01-01'
    );
    const { POST } = await import('../route');
    const res = await POST(post({ days: 3 }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'keyExpired' });
    expect(service.run).not.toHaveBeenCalled();
  });

  it('POST still runs when the key date is in the future or unknown', async () => {
    const { POST } = await import('../route');
    expect((await POST(post({ days: 3 }))).status).toBe(202);
  });
});
