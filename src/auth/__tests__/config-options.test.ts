/** @jest-environment node */
import { createAuth } from '../config';
import { createTestDb } from '../../db/testing';

// Synthetic data only. Asserts the resolved Better Auth options the app depends on.
const ORIGIN = 'http://localhost:3344';
const SECRET = 'test-secret-test-secret-test-secret-0123';

type Options = {
  appName: string;
  baseURL: string;
  trustedOrigins: string[];
  advanced: { database: { generateId: () => string } };
  rateLimit: {
    enabled: boolean;
    window: number;
    max: number;
    customRules: Record<string, unknown>;
  };
  session: { expiresIn: number; updateAge: number; cookieCache: { enabled: boolean } };
};

async function optionsFor() {
  const auth = createAuth(await createTestDb(), { secret: SECRET, origin: ORIGIN });
  return (auth as unknown as { options: Options }).options;
}

describe('auth options', () => {
  it('names the app and pins the base URL and trusted origin to the configured origin', async () => {
    const o = await optionsFor();
    expect(o.appName).toBe('Baseline');
    expect(o.baseURL).toBe(ORIGIN);
    expect(o.trustedOrigins).toEqual([ORIGIN]);
  });

  it('generates ULID ids for new auth rows', async () => {
    const o = await optionsFor();
    expect(o.advanced.database.generateId()).toHaveLength(26);
  });

  it('keeps rate limiting on, with the default window and a 100 request cap', async () => {
    const { rateLimit } = await optionsFor();
    expect(rateLimit).toMatchObject({ enabled: true, window: 60, max: 100 });
  });

  it('caps passkey endpoints at 20 requests per 60 seconds', async () => {
    const { rateLimit } = await optionsFor();
    expect(rateLimit.customRules).toEqual({ '/passkey/*': { window: 60, max: 20 } });
  });

  it('expires sessions after the idle lock, refreshes every 30 seconds, and never caches the cookie', async () => {
    const { session } = await optionsFor();
    expect(session).toEqual({
      expiresIn: 3600,
      updateAge: 30,
      cookieCache: { enabled: false },
    });
  });
});
