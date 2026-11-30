/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { planRepo } from '@/db/repos/plan';
import type { Db } from '@/db/client';
import { POST } from '../route';

const denied = jest.fn<Promise<Response | null>, [Request]>();
jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ requireSession: (r: Request) => denied(r) }));
const dbRef: { db?: Db } = {};
jest.mock('@/db', () => ({ getDb: jest.fn(async () => dbRef.db) }));
function requireDb(): Db {
  if (!dbRef.db) throw new Error('test DB not initialised');
  return dbRef.db;
}

// Synthetic data only. Dates are in 2030.
const WEEK = '2030-03-04';
const TUE = '2030-03-05';
const URL_ = 'http://localhost:3344/api/plan';
const post = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: 'POST',
    headers: { host: 'localhost:3344', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function addOne(): Promise<string> {
  const res = await POST(
    post({ action: 'addSlot', weekStart: WEEK, date: TUE, sport: 'running', minutes: 45 })
  );
  return ((await res.json()) as { id: string }).id;
}

describe('/api/plan POST', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    denied.mockResolvedValue(null);
    dbRef.db = await createTestDb();
  });

  it('refuses without a session before reading the body', async () => {
    denied.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
    const res = await POST(post({ action: 'addSlot' }));
    expect(res.status).toBe(401);
  });

  it('refuses a cross-site origin', async () => {
    const res = await POST(post({ action: 'addSlot' }, { origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
  });

  it('accepts a same-origin request', async () => {
    const res = await POST(
      post(
        { action: 'addSlot', weekStart: WEEK, date: TUE, sport: 'running' },
        { origin: 'http://localhost:3344' }
      )
    );
    expect(res.status).toBe(201);
  });

  it('refuses a non-object body and an unknown action', async () => {
    expect((await POST(post('nope'))).status).toBe(400);
    const res = await POST(post({ action: 'explode' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unknown action' });
  });

  it('adds a session, converting minutes to seconds', async () => {
    const id = await addOne();
    const row = await planRepo(requireDb()).slot(id);
    expect(row).toMatchObject({ durationS: 2700, weekStart: WEEK, date: TUE, sport: 'running' });
  });

  it('stores 0 minutes as no duration, not as a zero-length session', async () => {
    const res = await POST(
      post({ action: 'addSlot', weekStart: WEEK, date: TUE, sport: 'running', minutes: 0 })
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string };
    expect(await planRepo(requireDb()).slot(body.id)).toMatchObject({ durationS: null });
  });

  it('names the bad field only, with a 400, for each invalid input', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [
        { action: 'addSlot', weekStart: WEEK, date: TUE, sport: 'running', minutes: 1.5 },
        'minutes',
      ],
      [
        { action: 'addSlot', weekStart: WEEK, date: TUE, sport: 'running', intensity: 'max' },
        'intensity',
      ],
      [{ action: 'addSlot', weekStart: WEEK, date: '2030-02-30', sport: 'running' }, 'date'],
      [{ action: 'addSlot', weekStart: WEEK, date: TUE, sport: '' }, 'sport'],
    ];
    for (const [body, field] of cases) {
      const res = await POST(post(body));
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toContain(field);
    }
  });

  it('edits a session and moves it to another week', async () => {
    const id = await addOne();
    const res = await POST(post({ action: 'updateSlot', id, date: '2030-03-11', minutes: 60 }));
    expect(res.status).toBe(200);
    expect(await planRepo(requireDb()).slot(id)).toMatchObject({
      weekStart: '2030-03-11',
      durationS: 3600,
    });
  });

  it('returns 404 for an unknown slot id and 409 for a done slot', async () => {
    const unknown = await POST(post({ action: 'deleteSlot', id: '01UNKNOWN0000000000000000X' }));
    expect(unknown.status).toBe(404);

    const id = await addOne();
    await planRepo(requireDb()).setSlotStatus(id, 'done');
    const done = await POST(post({ action: 'deleteSlot', id }));
    expect(done.status).toBe(409);
  });

  it('deletes a planned session', async () => {
    const id = await addOne();
    const res = await POST(post({ action: 'deleteSlot', id }));
    expect(res.status).toBe(200);
    expect(await planRepo(requireDb()).slot(id)).toBeUndefined();
  });

  it('requires an id for update and delete', async () => {
    expect((await POST(post({ action: 'deleteSlot' }))).status).toBe(400);
    expect((await POST(post({ action: 'updateSlot', minutes: 30 }))).status).toBe(400);
  });
});
