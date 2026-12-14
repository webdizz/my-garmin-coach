import { requireSession } from '@/auth';
import { searchPlaces } from '@/weather/geocode';
import { createLimiter } from './rate-limit';

const QUERY_MIN = 2;
const QUERY_MAX = 80;
/** A query is at most 80 characters; 2 KB leaves room for JSON escapes and nothing more. */
const BODY_MAX_BYTES = 2048;
/** Outbound searches allowed per minute for the whole process. */
const SEARCHES_PER_MINUTE = 20;
const limiter = createLimiter(SEARCHES_PER_MINUTE, 60_000);

/**
 * Reads the body up to `max` bytes. Returns null as soon as it is longer, so an oversized body is
 * never fully buffered.
 */
async function readBounded(request: Request, max: number): Promise<string | null> {
  if (request.body === null) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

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
  const text = await readBounded(request, BODY_MAX_BYTES);
  if (text === null) {
    return Response.json({ error: 'body too large' }, { status: 413 });
  }
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const raw =
    body !== null && typeof body === 'object' ? (body as { query?: unknown }).query : null;
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (query.length < QUERY_MIN || query.length > QUERY_MAX) {
    return Response.json(
      { error: `query must be ${QUERY_MIN} to ${QUERY_MAX} characters` },
      { status: 400 }
    );
  }
  if (!limiter.take()) {
    return Response.json({ error: 'too many searches, try again in a minute' }, { status: 429 });
  }
  try {
    return Response.json({ places: await searchPlaces(query) });
  } catch {
    return Response.json({ error: 'place search failed' }, { status: 502 });
  }
}
