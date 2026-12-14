/** @jest-environment node */
import { searchPlaces } from '@/weather/geocode';
import { POST } from '../route';

const denied = jest.fn<Promise<Response | null>, [Request]>();
jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ requireSession: (r: Request) => denied(r) }));
jest.mock('@/weather/geocode', () => ({ searchPlaces: jest.fn() }));
const searchMock = searchPlaces as jest.MockedFunction<typeof searchPlaces>;

const post = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost:3344/api/you/places', {
    method: 'POST',
    headers: { host: 'localhost:3344', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/you/places POST', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    denied.mockResolvedValue(null);
    searchMock.mockResolvedValue([]);
  });

  it('refuses without a session, before searching', async () => {
    denied.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
    const res = await POST(post({ query: 'abc' }));
    expect(res.status).toBe(401);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('refuses a cross-site or unparseable origin', async () => {
    const a = await POST(post({ query: 'abc' }, { origin: 'https://evil.example' }));
    expect(a.status).toBe(403);
    expect(await a.json()).toEqual({ error: 'forbidden' });
    expect((await POST(post({ query: 'abc' }, { origin: 'null' }))).status).toBe(403);
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('allows a same-site origin', async () => {
    const res = await POST(post({ query: 'abc' }, { origin: 'http://localhost:3344' }));
    expect(res.status).toBe(200);
  });

  it.each([
    ['too short', { query: ' a ' }],
    ['too long', { query: 'x'.repeat(81) }],
    ['missing', {}],
    ['not a string', { query: 5 }],
    ['not an object', 'abc'],
  ])('rejects a %s query naming only the field', async (_n, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'query must be 2 to 80 characters' });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    const res = await POST(
      new Request('http://localhost:3344/api/you/places', {
        method: 'POST',
        headers: { host: 'localhost:3344' },
        body: '{nope',
      })
    );
    expect(res.status).toBe(400);
  });

  it('accepts boundary lengths and searches the trimmed query', async () => {
    const places = [{ label: 'Testville', region: 'Examplia', lat: 1, lon: 2 }];
    searchMock.mockResolvedValue(places);
    const res = await POST(post({ query: '  ab  ' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ places });
    expect(searchMock).toHaveBeenCalledWith('ab');
    expect((await POST(post({ query: 'x'.repeat(80) }))).status).toBe(200);
  });

  it('returns 502 without echoing the query on provider failure', async () => {
    searchMock.mockRejectedValue(new Error('secretplace'));
    const res = await POST(post({ query: 'secretplace' }));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toBe('{"error":"place search failed"}');
  });

  it('refuses a body over the size bound before parsing it', async () => {
    const res = await POST(post({ query: 'abc', pad: 'x'.repeat(5000) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'body too large' });
    expect(searchMock).not.toHaveBeenCalled();
  });

  // Last on purpose: the limiter is per process, so this spends the shared budget for the file.
  it('stops searching once the per-process budget is spent', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 30; i++) statuses.push((await POST(post({ query: 'abc' }))).status);
    expect(statuses).toContain(429);
    expect(searchMock.mock.calls.length).toBeLessThanOrEqual(20);
  });
});
