import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import {
  COACH_ROLES,
  coachMessage,
  coachThread,
  type CoachMessageRow,
  type SuggestionMetric,
} from '../schema';
import { CoachInputError, CoachNotFoundError } from './coach-thread';

export { CoachInputError, CoachNotFoundError };

const MAX_CONTENT = 20_000;

export interface AppendMessageInput {
  role: (typeof COACH_ROLES)[number];
  content: string;
  tokenCount?: number;
  toolCalls?: unknown;
  citedMetrics?: SuggestionMetric[];
}

function role(value: unknown): (typeof COACH_ROLES)[number] {
  if (typeof value !== 'string' || !(COACH_ROLES as readonly string[]).includes(value)) {
    throw new CoachInputError('role is not a known coach role');
  }
  return value as (typeof COACH_ROLES)[number];
}

function content(value: unknown, allowEmpty: boolean): string {
  if (typeof value !== 'string' || (!allowEmpty && value.trim().length === 0)) {
    throw new CoachInputError('content is required');
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_CONTENT) {
    throw new CoachInputError(`content must be at most ${MAX_CONTENT} characters`);
  }
  return trimmed;
}

const MAX_SEARCH_LIMIT = 100;

/**
 * Turns free text into a safe FTS5 query: each whitespace-separated term becomes a quoted phrase, with
 * embedded quotes doubled. Operators (`*`, `-`, `:`, `AND`, `OR`, `NOT`, parentheses) then match as plain text
 * and cannot make the query throw. Returns null when nothing is left to search for.
 */
function toFtsQuery(raw: string): string | null {
  const terms = raw
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => `"${t.replace(/"/g, '""')}"`);
  return terms.length > 0 ? terms.join(' ') : null;
}

function searchLimit(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_SEARCH_LIMIT) {
    throw new CoachInputError(`limit must be an integer from 1 to ${MAX_SEARCH_LIMIT}`);
  }
  return value as number;
}

export interface CoachSearchHit {
  messageId: string;
  threadId: string;
  snippet: string;
}

function tokenCount(value: unknown): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new CoachInputError('tokenCount must be a non-negative integer');
  }
  return value as number;
}

/**
 * Messages are provider-neutral. The FTS row is written by this repo, in the same transaction as the
 * message and the thread bump. There are no SQL triggers.
 */
export function coachMessageRepo(db: Db) {
  return {
    async append(threadId: string, input: AppendMessageInput): Promise<CoachMessageRow> {
      const roleValue = role(input.role);
      const toolCalls = input.toolCalls ?? null;
      // A tool-calling assistant turn may have no text. Every other turn needs content.
      const allowEmpty = (roleValue === 'assistant' || roleValue === 'tool') && toolCalls !== null;
      const values = {
        role: roleValue,
        content: content(input.content, allowEmpty),
        tokenCount: tokenCount(input.tokenCount),
        toolCalls,
        citedMetrics: input.citedMetrics ?? null,
      };
      const now = new Date();
      return db.transaction(async (tx) => {
        const thread = (
          await tx
            .select({ id: coachThread.id })
            .from(coachThread)
            .where(eq(coachThread.id, threadId))
            .limit(1)
        ).at(0);
        if (!thread) throw new CoachNotFoundError('thread not found');

        const [row] = await tx
          .insert(coachMessage)
          .values({ ...values, threadId, createdAt: now })
          .returning();
        await tx.run(
          sql`INSERT INTO coach_message_fts (message_id, content) VALUES (${row.id}, ${row.content})`
        );
        await tx.update(coachThread).set({ updatedAt: now }).where(eq(coachThread.id, threadId));
        return row;
      });
    },

    /** Full-text search over message content, best match first. Empty input returns no hits. */
    async search(query: string, limit: number): Promise<CoachSearchHit[]> {
      const max = searchLimit(limit);
      const match = toFtsQuery(query);
      if (match === null) return [];
      const rows = await db.all<{ messageId: string; threadId: string; snippet: string }>(
        sql`SELECT f.message_id AS messageId,
                   m.threadId AS threadId,
                   snippet(coach_message_fts, 1, '[', ']', '…', 10) AS snippet
            FROM coach_message_fts f
            JOIN coach_message m ON m.id = f.message_id
            WHERE coach_message_fts MATCH ${match}
            ORDER BY f.rank
            LIMIT ${max}`
      );
      return rows;
    },

    /** Oldest first. Ties in `createdAt` fall back to the monotonic ULID, which keeps insertion order. */
    async listByThread(threadId: string): Promise<CoachMessageRow[]> {
      return db
        .select()
        .from(coachMessage)
        .where(eq(coachMessage.threadId, threadId))
        .orderBy(asc(coachMessage.createdAt), asc(coachMessage.id));
    },
  };
}
