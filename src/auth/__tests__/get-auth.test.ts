/** @jest-environment node */
import { createTestDb } from '../../db/testing';

jest.mock('server-only', () => ({}));
jest.mock('../../db', () => ({ getDb: jest.fn() }));

// Synthetic data only.
const KEY = Symbol.for('garmin-coach.auth');
const SECRET_32 = 'a'.repeat(32);
const shared = globalThis as Record<symbol, unknown>;

async function loadGetAuth() {
  const { getDb } = jest.requireMock<{ getDb: jest.Mock }>('../../db');
  getDb.mockResolvedValue(await createTestDb());
  return (await import('../index')).getAuth;
}

beforeEach(() => {
  jest.resetModules();
  shared[KEY] = undefined;
  delete process.env.APP_ORIGIN;
  process.env.BETTER_AUTH_SECRET = SECRET_32;
});

describe('getAuth configuration', () => {
  it('defaults the origin to the local dev server when APP_ORIGIN is unset', async () => {
    const getAuth = await loadGetAuth();
    const auth = (await getAuth()) as unknown as { options: { baseURL: string } };
    expect(auth.options.baseURL).toBe('http://localhost:3344');
  });

  it('uses APP_ORIGIN when it is set', async () => {
    process.env.APP_ORIGIN = 'https://garmin.example.test';
    const getAuth = await loadGetAuth();
    const auth = (await getAuth()) as unknown as { options: { baseURL: string } };
    expect(auth.options.baseURL).toBe('https://garmin.example.test');
  });

  it('accepts a secret of exactly 32 characters', async () => {
    const getAuth = await loadGetAuth();
    await expect(getAuth()).resolves.toBeDefined();
  });

  it('refuses a secret of 31 characters, naming the requirement', async () => {
    process.env.BETTER_AUTH_SECRET = 'a'.repeat(31);
    const getAuth = await loadGetAuth();
    await expect(getAuth()).rejects.toThrow(
      'BETTER_AUTH_SECRET must be set to at least 32 random characters'
    );
  });

  it('refuses an unset secret with the same named error', async () => {
    delete process.env.BETTER_AUTH_SECRET;
    const getAuth = await loadGetAuth();
    await expect(getAuth()).rejects.toThrow(
      'BETTER_AUTH_SECRET must be set to at least 32 random characters'
    );
  });
});

describe('getAuth sharing', () => {
  it('shares one instance through globalThis under the named key', async () => {
    const getAuth = await loadGetAuth();
    const first = await getAuth();
    expect(shared[KEY]).toBeInstanceOf(Promise);
    expect(await getAuth()).toBe(first);
  });

  it('clears the shared promise after a failed start, so the next call can retry', async () => {
    delete process.env.BETTER_AUTH_SECRET;
    const getAuth = await loadGetAuth();
    await expect(getAuth()).rejects.toThrow();
    expect(shared[KEY]).toBeUndefined();
  });
});
