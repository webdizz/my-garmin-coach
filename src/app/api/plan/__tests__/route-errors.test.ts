/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { DayInputError } from '@/db/repos/day';
import { planRepo, PlanInputError, PlanNotFoundError, PlanStateError } from '@/db/repos/plan';
import { POST } from '../route';

jest.mock('server-only', () => ({}));
jest.mock('@/auth', () => ({ requireSession: jest.fn(async () => null) }));
const dbRef: { db?: Db } = {};
jest.mock('@/db', () => ({ getDb: jest.fn(async () => dbRef.db) }));
jest.mock('@/db/repos/plan', () => {
  const actual = jest.requireActual<typeof import('@/db/repos/plan')>('@/db/repos/plan');
  return { ...actual, planRepo: jest.fn() };
});

const mockedPlanRepo = planRepo as unknown as jest.Mock;

const post = (body: unknown) =>
  new Request('http://localhost:3344/api/plan', {
    method: 'POST',
    headers: { host: 'localhost:3344' },
    body: JSON.stringify(body),
  });

/** Makes every repo call the route makes fail with the given error. */
function failWith(err: unknown) {
  mockedPlanRepo.mockReturnValue({
    pickToday: jest.fn(async () => {
      throw err;
    }),
    unpickToday: jest.fn(async () => {
      throw err;
    }),
  });
}

describe('/api/plan POST error mapping', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    dbRef.db = await createTestDb();
  });

  it('maps PlanNotFoundError to 404 with its message on pick', async () => {
    failWith(new PlanNotFoundError('week not found'));
    const res = await POST(post({ action: 'pick', id: 'rest' }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'week not found' });
  });

  it('maps PlanNotFoundError to 404 on unpick too', async () => {
    failWith(new PlanNotFoundError('week not found'));
    const res = await POST(post({ action: 'unpick' }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'week not found' });
  });

  it('maps PlanStateError to 409 with its message', async () => {
    failWith(new PlanStateError('already matched'));
    const res = await POST(post({ action: 'pick', id: 'rest' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'already matched' });
  });

  it('maps PlanInputError to 400 with its message', async () => {
    failWith(new PlanInputError('bad slot'));
    const res = await POST(post({ action: 'pick', id: 'rest' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad slot' });
  });

  it('maps DayInputError to 400 with its message', async () => {
    failWith(new DayInputError('bad day'));
    const res = await POST(post({ action: 'unpick' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad day' });
  });

  it('rethrows errors it does not own, so the framework reports them', async () => {
    failWith(new Error('disk on fire'));
    await expect(POST(post({ action: 'pick', id: 'rest' }))).rejects.toThrow('disk on fire');
    await expect(POST(post({ action: 'unpick' }))).rejects.toThrow('disk on fire');
  });
});
