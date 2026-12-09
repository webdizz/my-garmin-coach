import { requireSession } from '@/auth';
import { getDb } from '@/db';
import { DayInputError } from '@/db/repos/day';
import { planRepo, PlanInputError, PlanNotFoundError, PlanStateError } from '@/db/repos/plan';
import { isPickOptionId } from '@/plan/pick-id';
import { getTodayOptions } from '@/plan/recommend/state';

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

const MAX_OPTION_ID = 64;

function errorResponse(err: unknown): Response {
  if (err instanceof PlanNotFoundError)
    return Response.json({ error: err.message }, { status: 404 });
  if (err instanceof PlanStateError) return Response.json({ error: err.message }, { status: 409 });
  if (err instanceof PlanInputError || err instanceof DayInputError) return bad(err.message);
  throw err;
}

/**
 * Picks one of today's options. The option is looked up on the server, so the phone cannot pick
 * something the ceiling does not allow. The date is today's local day, never taken from the client.
 */
async function pick(id: unknown): Promise<Response> {
  if (typeof id !== 'string' || id.length === 0 || id.length > MAX_OPTION_ID) {
    return bad('id is required');
  }
  const db = await getDb();
  const state = await getTodayOptions(db);
  const option = state.options.find((o) => o.id === id);
  if (!option) return bad("id is not one of today's options");
  await planRepo(db).pickToday(
    {
      date: state.asOf,
      sport: option.family,
      sessionType: option.id,
      // Library medians of an even count are averages (e.g. 1800.5 s). Slots store whole seconds.
      durationS: option.durationS === null ? null : Math.round(option.durationS),
      intensity: option.intensity === 'rest' ? null : option.intensity,
    },
    isPickOptionId
  );
  return Response.json({ ok: true }, { status: 201 });
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  if (isCrossSite(request.headers.get('origin'), request.headers.get('host'))) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  // Stryker disable next-line ArrowFunction: equivalent; undefined and null both fail the guard below
  const body: unknown = await request.json().catch(() => null);
  if (body === null || typeof body !== 'object') return bad('body must be a JSON object');
  const input = body as Record<string, unknown>;

  try {
    switch (input.action) {
      case 'pick':
        return await pick(input.id);
      case 'unpick': {
        const db = await getDb();
        const state = await getTodayOptions(db);
        await planRepo(db).unpickToday(state.asOf, isPickOptionId);
        return Response.json({ ok: true });
      }
      default:
        return bad('unknown action');
    }
  } catch (err) {
    return errorResponse(err);
  }
}
