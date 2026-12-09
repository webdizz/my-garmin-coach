/** @jest-environment node */
import { afterEnrollment, completeRegistration, createAuth } from '../config';
import { createEnrollmentToken, ENROLL_TTL_MS, ensureOwner } from '../enroll';
import { createTestDb } from '../../db/testing';
import { user } from '../../db/schema';
import { eq } from 'drizzle-orm';

// Synthetic data only.
const ORIGIN = 'http://localhost:3344';
const SECRET = 'test-secret-test-secret-test-secret-0123';
const REGISTER = `${ORIGIN}/api/auth/passkey/generate-register-options`;

function headers() {
  return new Headers({ origin: ORIGIN, host: 'localhost:3344' });
}

describe('enrollment token lifetime and owner row', () => {
  it('lasts exactly 15 minutes', () => {
    expect(ENROLL_TTL_MS).toBe(15 * 60 * 1000);
  });

  it('creates the owner as a verified user named Owner', async () => {
    const db = await createTestDb();
    const owner = await ensureOwner(db);
    expect(owner).toMatchObject({
      name: 'Owner',
      email: 'owner@garmin-coach.local',
      emailVerified: true,
    });
    const [row] = await db.select().from(user).where(eq(user.id, owner.id));
    expect(row.emailVerified).toBe(true);
  });
});

describe('completeRegistration', () => {
  it('does nothing when registration has no enrollment link', async () => {
    const db = await createTestDb();
    await expect(completeRegistration(db, undefined)).resolves.toBeUndefined();
    await expect(completeRegistration(db, null)).resolves.toBeUndefined();
  });

  it('consumes a live link once, then refuses it with a named error', async () => {
    const db = await createTestDb();
    const { token } = await createEnrollmentToken(db);
    await expect(completeRegistration(db, token)).resolves.toBeUndefined();
    await expect(completeRegistration(db, token)).rejects.toThrow(
      'Enrollment link expired or already used'
    );
  });

  it('refuses an unknown link', async () => {
    const db = await createTestDb();
    await expect(completeRegistration(db, 'not-a-real-token')).rejects.toThrow(
      'Enrollment link expired or already used'
    );
  });
});

describe('afterEnrollment hook', () => {
  it('consumes the link it is given, so the same link cannot register twice', async () => {
    const db = await createTestDb();
    const { token } = await createEnrollmentToken(db);
    const hook = afterEnrollment(db);
    await expect(hook({ context: token })).resolves.toBeUndefined();
    await expect(hook({ context: token })).rejects.toThrow(
      'Enrollment link expired or already used'
    );
  });

  it('lets a registration without a link through untouched', async () => {
    const db = await createTestDb();
    await expect(afterEnrollment(db)({})).resolves.toBeUndefined();
  });
});

describe('registration options over HTTP', () => {
  async function auth() {
    const db = await createTestDb();
    return { db, auth: createAuth(db, { secret: SECRET, origin: ORIGIN }) };
  }

  it('names the missing enrollment link in the 401 body', async () => {
    const { auth: a } = await auth();
    const res = await a.handler(new Request(REGISTER, { headers: headers() }));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ message: 'Enrollment link required' });
  });

  it('issues registration options for a valid link, naming the app as the relying party', async () => {
    const { db, auth: a } = await auth();
    await ensureOwner(db);
    const { token } = await createEnrollmentToken(db);
    const res = await a.handler(
      new Request(`${REGISTER}?context=${token}`, { headers: headers() })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ rp: { id: 'localhost', name: 'Baseline' } });
  });

  it('refuses a link whose expiry is exactly now', async () => {
    const { db, auth: a } = await auth();
    await ensureOwner(db);
    const { token, expiresAt } = await createEnrollmentToken(db);
    const spy = jest.spyOn(Date, 'now').mockReturnValue(expiresAt.getTime());
    try {
      const res = await a.handler(
        new Request(`${REGISTER}?context=${token}`, { headers: headers() })
      );
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({
        message: 'Enrollment link expired or already used',
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses a valid link when no owner exists yet, and names the link', async () => {
    const { db, auth: a } = await auth();
    const { token } = await createEnrollmentToken(db);
    const res = await a.handler(
      new Request(`${REGISTER}?context=${token}`, { headers: headers() })
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      message: 'Enrollment link expired or already used',
    });
  });
});
