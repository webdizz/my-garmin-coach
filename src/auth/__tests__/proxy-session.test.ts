/** @jest-environment node */
import { NextRequest } from 'next/server';
import { getAuth } from '@/auth';
import { proxy, config } from '@/proxy';

// Synthetic data only. Replaces the session lookup so each branch of the gate can be driven.
jest.mock('@/auth', () => ({ getAuth: jest.fn() }));

const getAuthMock = getAuth as jest.MockedFunction<typeof getAuth>;

function sessionAnswer(response: unknown, headers: Headers | undefined) {
  getAuthMock.mockResolvedValue({
    api: { getSession: jest.fn().mockResolvedValue({ response, headers }) },
  } as unknown as Awaited<ReturnType<typeof getAuth>>);
}

const page = (path: string) => new NextRequest(`http://localhost:3344${path}`);

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('proxy session branches', () => {
  it('skips the session lookup entirely for public paths', async () => {
    const res = await proxy(page('/login'));
    expect(res.status).toBe(200);
    expect(getAuthMock).not.toHaveBeenCalled();
  });

  it('lets a page through when a session exists, and forwards the refreshed cookie', async () => {
    sessionAnswer({ session: { id: 's1' } }, new Headers({ 'set-cookie': 'sess=abc; Path=/' }));
    const res = await proxy(page('/trends'));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('sess=abc');
  });

  it('sends a page without a session to /login, even if the lookup returned headers', async () => {
    sessionAnswer(null, new Headers({ 'set-cookie': 'sess=stale; Path=/' }));
    const res = await proxy(page('/trends'));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location') ?? '').pathname).toBe('/login');
  });

  it('answers an API call without a session with a 401 JSON body', async () => {
    sessionAnswer(null, new Headers());
    const res = await proxy(page('/api/sync'));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('adds no set-cookie header when the lookup refreshed nothing', async () => {
    sessionAnswer({ session: { id: 's1' } }, new Headers());
    const res = await proxy(page('/trends'));
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('adds no set-cookie header when the lookup returns no headers at all', async () => {
    sessionAnswer({ session: { id: 's1' } }, undefined);
    const res = await proxy(page('/trends'));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('treats a failed session lookup as no session, and logs only the error message', async () => {
    getAuthMock.mockRejectedValue(new Error('boom'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await proxy(page('/trends'));
    expect(res.status).toBe(307);
    expect(log).toHaveBeenCalledWith('[auth] session check failed:', 'boom');
  });

  it('logs "unknown" when the failure is not an Error', async () => {
    getAuthMock.mockRejectedValue('not an error object');
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await proxy(page('/api/sync'));
    expect(res.status).toBe(401);
    expect(log).toHaveBeenCalledWith('[auth] session check failed:', 'unknown');
  });

  it('matches every route except static assets', () => {
    expect(config.matcher).toEqual(['/((?!_next/static|_next/image|favicon.ico).*)']);
  });
});
