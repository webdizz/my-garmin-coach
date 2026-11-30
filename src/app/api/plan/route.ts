import { requireSession } from '@/auth';
import { getDb } from '@/db';
import { DayInputError } from '@/db/repos/day';
import { planRepo, PlanInputError, PlanNotFoundError, PlanStateError } from '@/db/repos/plan';

/** Same guard order as /api/you: session, then cross-site origin, then body validation. */
function isCrossSite(origin: string | null, host: string | null): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

const bad = (message: string) => Response.json({ error: message }, { status: 400 });

/**
 * Minutes from the UI become seconds for storage. A whole number of minutes is accepted.
 * 0 and null both mean "no duration" and are stored as null.
 */
function minutesToSeconds(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new PlanInputError('minutes must be a whole number of minutes');
  }
  return value === 0 ? null : value * 60;
}

/** Copies only the session fields, converting minutes, so the repo sees its own field names. */
function sessionFields(input: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const key of ['date', 'sport', 'sessionType', 'intensity'] as const) {
    if (input[key] !== undefined) fields[key] = input[key];
  }
  if (input.minutes !== undefined) fields.durationS = minutesToSeconds(input.minutes);
  return fields;
}

function errorResponse(err: unknown): Response {
  if (err instanceof PlanNotFoundError)
    return Response.json({ error: err.message }, { status: 404 });
  if (err instanceof PlanStateError) return Response.json({ error: err.message }, { status: 409 });
  if (err instanceof PlanInputError || err instanceof DayInputError) return bad(err.message);
  throw err;
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  if (isCrossSite(request.headers.get('origin'), request.headers.get('host'))) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (body === null || typeof body !== 'object') return bad('body must be a JSON object');
  const input = body as Record<string, unknown>;
  const repo = planRepo(await getDb());

  try {
    switch (input.action) {
      case 'addSlot': {
        const row = await repo.addSlot({
          weekStart: input.weekStart,
          ...sessionFields(input),
          date: input.date,
          sport: input.sport,
        });
        return Response.json({ ok: true, id: row.id }, { status: 201 });
      }
      case 'updateSlot': {
        if (typeof input.id !== 'string') return bad('id is required');
        await repo.updateSlot(input.id, sessionFields(input));
        return Response.json({ ok: true });
      }
      case 'deleteSlot': {
        if (typeof input.id !== 'string') return bad('id is required');
        await repo.deleteSlot(input.id);
        return Response.json({ ok: true });
      }
      default:
        return bad('unknown action');
    }
  } catch (err) {
    return errorResponse(err);
  }
}
