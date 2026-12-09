/** @jest-environment node */
import { eq } from 'drizzle-orm';
import { createTestDb } from '@/db/testing';
import { planRepo } from '@/db/repos/plan';
import { planSlot } from '@/db/schema';
import type { Db } from '@/db/client';
import { getTodayOptions } from '@/plan/recommend/state';
import { localDay } from '@/you/state';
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

const URL_ = 'http://localhost:3344/api/plan';
const post = (body?: unknown, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: 'POST',
    headers: { host: 'localhost:3344', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Today's offered option ids, read from the same rules the route uses. Synthetic empty history. */
async function todayIds(): Promise<{ rest: string; explore: string }> {
  const state = await getTodayOptions(requireDb());
  const explore = state.options.find((o) => o.source === 'explore');
  if (!explore) throw new Error('no explore option');
  return { rest: 'rest', explore: explore.id };
}

async function todaySlots() {
  return requireDb()
    .select()
    .from(planSlot)
    .where(eq(planSlot.date, localDay(new Date())));
}

describe('/api/plan POST', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    denied.mockResolvedValue(null);
    dbRef.db = await createTestDb();
  });

  it('returns the session denial when the request has no session', async () => {
    denied.mockResolvedValue(new Response(null, { status: 401 }));
    const res = await POST(post({ action: 'pick', id: 'rest' }));
    expect(res.status).toBe(401);
    expect(await todaySlots()).toEqual([]);
  });

  it('refuses a cross-site origin with 403 and the forbidden body', async () => {
    const res = await POST(
      post({ action: 'pick', id: 'rest' }, { origin: 'https://evil.example' })
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'forbidden' });
    expect(await todaySlots()).toEqual([]);
  });

  it('refuses an origin that is not a parseable URL, as cross-site', async () => {
    const res = await POST(post({ action: 'pick', id: 'rest' }, { origin: 'not a url' }));
    expect(res.status).toBe(403);
    expect(await todaySlots()).toEqual([]);
  });

  it('accepts a same-site origin that matches the host', async () => {
    const ids = await todayIds();
    const res = await POST(
      post({ action: 'pick', id: ids.rest }, { origin: 'http://localhost:3344' })
    );
    expect(res.status).toBe(201);
    expect(await todaySlots()).toHaveLength(1);
  });

  it('refuses a body that is not a JSON object, with the exact message', async () => {
    const res = await POST(
      new Request(URL_, { method: 'POST', headers: { host: 'localhost:3344' }, body: 'nope' })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'body must be a JSON object' });
  });

  it('refuses a JSON null body, which is not an object', async () => {
    const res = await POST(post(null));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'body must be a JSON object' });
  });

  it('refuses a JSON primitive body such as a string or number', async () => {
    const str = await POST(post('text'));
    expect(str.status).toBe(400);
    expect(await str.json()).toEqual({ error: 'body must be a JSON object' });
    const num = await POST(post(5));
    expect(num.status).toBe(400);
    expect(await num.json()).toEqual({ error: 'body must be a JSON object' });
  });

  it('treats a JSON array as an object with no action, so it is an unknown action', async () => {
    const res = await POST(post([]));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unknown action' });
  });

  it('refuses an unknown action with the exact message', async () => {
    const res = await POST(post({ action: 'addSlot' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unknown action' });
  });

  it('refuses a pick without an id, naming the field only', async () => {
    const res = await POST(post({ action: 'pick' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'id is required' });
  });

  it('refuses an empty id and a non-string id as missing', async () => {
    const empty = await POST(post({ action: 'pick', id: '' }));
    expect(await empty.json()).toEqual({ error: 'id is required' });
    const numeric = await POST(post({ action: 'pick', id: 42 }));
    expect(numeric.status).toBe(400);
    expect(await numeric.json()).toEqual({ error: 'id is required' });
  });

  it('refuses an id longer than 64 characters as missing, and lets 64 through to the lookup', async () => {
    const tooLong = await POST(post({ action: 'pick', id: 'x'.repeat(65) }));
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toEqual({ error: 'id is required' });

    const atLimit = await POST(post({ action: 'pick', id: 'x'.repeat(64) }));
    expect(atLimit.status).toBe(400);
    expect(await atLimit.json()).toEqual({ error: "id is not one of today's options" });
  });

  it('refuses an id that is not one of today’s options', async () => {
    const res = await POST(post({ action: 'pick', id: 'not-an-option' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "id is not one of today's options" });
    expect(await todaySlots()).toEqual([]);
  });

  it('picks rest, stores a planned slot for today and answers the ok body with 201', async () => {
    const ids = await todayIds();
    const res = await POST(post({ action: 'pick', id: ids.rest }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    const [slot] = await todaySlots();
    expect(slot).toMatchObject({
      sport: 'rest',
      sessionType: 'rest',
      intensity: null,
      status: 'planned',
    });
  });

  it('replaces an earlier pick with another option for today', async () => {
    const ids = await todayIds();
    await POST(post({ action: 'pick', id: ids.rest }));
    const res = await POST(post({ action: 'pick', id: ids.explore }));
    expect(res.status).toBe(201);
    const slots = await todaySlots();
    expect(slots).toHaveLength(1);
    expect(slots[0].sessionType).toBe(ids.explore);
  });

  it('unpicks today, removes the open slot and answers the ok body with 200', async () => {
    const ids = await todayIds();
    await POST(post({ action: 'pick', id: ids.rest }));
    const res = await POST(post({ action: 'unpick' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await todaySlots()).toEqual([]);
  });

  it('answers 409 when today’s pick is matched, for both pick and unpick', async () => {
    const ids = await todayIds();
    await POST(post({ action: 'pick', id: ids.rest }));
    const [slot] = await todaySlots();
    await planRepo(requireDb()).setSlotStatus(slot.id, 'done');
    const pick = await POST(post({ action: 'pick', id: ids.explore }));
    expect(pick.status).toBe(409);
    expect(await pick.json()).toEqual({ error: "today's pick is done" });
    const unpick = await POST(post({ action: 'unpick' }));
    expect(unpick.status).toBe(409);
    expect(await unpick.json()).toEqual({ error: "today's pick is done; it cannot be removed" });
    expect(await todaySlots()).toHaveLength(1);
  });
});
