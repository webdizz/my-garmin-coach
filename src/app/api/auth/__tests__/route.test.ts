/** @jest-environment node */
import { GET, POST } from '../[...all]/route';

const handle = jest.fn<Promise<Response>, [Request]>();
jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ getAuth: async () => ({ handler: (r: Request) => handle(r) }) }));

describe('/api/auth catch-all', () => {
  beforeEach(() => {
    handle.mockReset();
    handle.mockResolvedValue(Response.json({ from: 'better-auth' }, { status: 207 }));
  });

  it('hands GET requests, unchanged, to the auth handler and returns its response', async () => {
    const req = new Request('http://localhost:3344/api/auth/session');
    const res = await GET(req);
    expect(handle).toHaveBeenCalledWith(req);
    expect(res.status).toBe(207);
    expect(await res.json()).toEqual({ from: 'better-auth' });
  });

  it('hands POST requests to the same auth handler', async () => {
    const req = new Request('http://localhost:3344/api/auth/passkey', { method: 'POST' });
    const res = await POST(req);
    expect(handle).toHaveBeenCalledWith(req);
    expect(res.status).toBe(207);
  });
});
