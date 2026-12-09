import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { passkey } from '@better-auth/passkey';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import type { Db } from '../db/client';
import { newId } from '../db/id';
import * as schema from '../db/schema';
import { consumeEnrollmentToken, enrollIdentifier, findOwner } from './enroll';

/** Idle time after which a session is locked. Activity slides the expiry forward. */
export const IDLE_LOCK_SECONDS = 60 * 60;
/** How often an active session is written back to the database (seconds). */
const SESSION_REFRESH_SECONDS = 30;
/**
 * Passkey endpoints are public (no session yet). Cap them per client so a token cannot be
 * brute-forced and sign-in cannot be hammered. Single-user app, so the limit is generous.
 */
const PASSKEY_RATE_LIMIT = { window: 60, max: 20 } as const;

export interface AuthOptions {
  /** At least 32 random characters. */
  secret: string;
  /** Origin the app is served from, e.g. `http://localhost:3344`. Fixes the passkey RP ID. */
  origin: string;
}

const unauthorized = (message: string) => new APIError('UNAUTHORIZED', { message });

/**
 * Consumes the enrollment link once registration succeeds. Only the link path carries a context; a
 * signed-in owner adding a device has none and is let through.
 */
export async function completeRegistration(
  db: Db,
  context: string | null | undefined
): Promise<void> {
  if (!context) return;
  const used = await consumeEnrollmentToken(db, context);
  if (!used) throw unauthorized('Enrollment link expired or already used');
}

/** The passkey plugin's `afterVerification` hook: consumes the link once registration succeeds. */
export const afterEnrollment =
  (db: Db) =>
  ({ context }: { context?: string | null }) =>
    completeRegistration(db, context);

/**
 * Single-user, passkey-only auth. No sign-up, no password, no social login:
 * the only way to add a credential is an enrollment token minted from the host
 * (`npm run auth:enroll`) or an existing session.
 */
export function createAuth(db: Db, { secret, origin }: AuthOptions) {
  const rpID = new URL(origin).hostname;

  return betterAuth({
    appName: 'Baseline',
    secret,
    baseURL: origin,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    advanced: { database: { generateId: () => newId() } },
    // Explicit: Better Auth enables its limiter only in production by default.
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: { '/passkey/*': PASSKEY_RATE_LIMIT },
    },
    session: {
      expiresIn: IDLE_LOCK_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      // Revocation (Lock now) must take effect on the next request.
      cookieCache: { enabled: false },
    },
    plugins: [
      passkey({
        rpID,
        // Stryker disable next-line StringLiteral: the passkey plugin falls back to appName, which is the same 'Baseline'.
        rpName: 'Baseline',
        origin,
        // Discoverable credentials so sign-in needs no username; Face ID / PIN is mandatory.
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        registration: {
          requireSession: false,
          async resolveUser({ ctx, context }) {
            if (!context) throw unauthorized('Enrollment link required');
            const row = await ctx.context.internalAdapter.findVerificationValue(
              enrollIdentifier(context)
            );
            if (!row || row.expiresAt.getTime() <= Date.now()) {
              throw unauthorized('Enrollment link expired or already used');
            }
            const owner = await findOwner(db);
            if (!owner) throw unauthorized('Enrollment link expired or already used');
            return { id: owner.id, name: owner.email, displayName: owner.name };
          },
          afterVerification: afterEnrollment(db),
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
