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

  it('refuses a cross-site origin with 403', async () => {
    const res = await POST(
      post({ action: 'pick', id: 'rest' }, { origin: 'https://evil.example' })
    );
    expect(res.status).toBe(403);
    expect(await todaySlots()).toEqual([]);
  });

  it('refuses a body that is not a JSON object', async () => {
    const res = await POST(
      new Request(URL_, { method: 'POST', headers: { host: 'localhost:3344' }, body: 'nope' })
    );
    expect(res.status).toBe(400);
  });

  it('refuses an unknown action', async () => {
    const res = await POST(post({ action: 'addSlot' }));
    expect(res.status).toBe(400);
  });

  it('refuses a pick without an id, naming the field only', async () => {
    const res = await POST(post({ action: 'pick' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'id is required' });
  });

  it('refuses an id that is not one of today’s options', async () => {
    const res = await POST(post({ action: 'pick', id: 'not-an-option' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "id is not one of today's options" });
    expect(await todaySlots()).toEqual([]);
  });

  it('picks rest and stores a planned slot for today', async () => {
    const ids = await todayIds();
    const res = await POST(post({ action: 'pick', id: ids.rest }));
    expect(res.status).toBe(201);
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

  it('unpicks today and removes the open slot', async () => {
    const ids = await todayIds();
    await POST(post({ action: 'pick', id: ids.rest }));
    const res = await POST(post({ action: 'unpick' }));
    expect(res.status).toBe(200);
    expect(await todaySlots()).toEqual([]);
  });

  it('answers 409 when today’s pick is matched, for both pick and unpick', async () => {
    const ids = await todayIds();
    await POST(post({ action: 'pick', id: ids.rest }));
    const [slot] = await todaySlots();
    await planRepo(requireDb()).setSlotStatus(slot.id, 'done');
    expect((await POST(post({ action: 'pick', id: ids.explore }))).status).toBe(409);
    expect((await POST(post({ action: 'unpick' }))).status).toBe(409);
    expect(await todaySlots()).toHaveLength(1);
  });
});
