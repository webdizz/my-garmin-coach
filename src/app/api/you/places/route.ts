import { requireSession } from '@/auth';
import { searchPlaces } from '@/weather/geocode';

const QUERY_MIN = 2;
const QUERY_MAX = 80;

/** True when Origin names another site, or is unparseable. Same rule as /api/you. */
function isCrossSite(origin: string | null, host: string | null): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/**
 * Place search for the You screen. POST `{ query }` → `{ places }`. Session first, then origin check.
 * The query is a place the owner cares about: errors name the field only and nothing is logged.
 */
export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  if (isCrossSite(request.headers.get('origin'), request.headers.get('host'))) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }
  // Stryker disable next-line ArrowFunction: equivalent; undefined and null fail the same check
  const body: unknown = await request.json().catch(() => null);
  const raw =
    body !== null && typeof body === 'object' ? (body as { query?: unknown }).query : null;
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (query.length < QUERY_MIN || query.length > QUERY_MAX) {
    return Response.json(
      { error: `query must be ${QUERY_MIN} to ${QUERY_MAX} characters` },
      { status: 400 }
    );
  }
  try {
    return Response.json({ places: await searchPlaces(query) });
  } catch {
    return Response.json({ error: 'place search failed' }, { status: 502 });
  }
}
