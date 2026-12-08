import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { coachThread, type CoachThreadRow } from '../schema';
import { InputError } from '../input-error';

const MAX_TITLE = 120;

/** A coach call names a thread that does not exist. Routes map this to 404. */
export class CoachNotFoundError extends Error {}

/** Bad input to a coach call. The message names the field only, never the value. */
export class CoachInputError extends InputError {}

function title(value: unknown): string {
  if (typeof value !== 'string') throw new CoachInputError('title must be a string');
  const trimmed = value.trim();
  if (trimmed.length > MAX_TITLE) {
    throw new CoachInputError(`title must be at most ${MAX_TITLE} characters`);
  }
  return trimmed;
}

/** Threads are free, not tied to a plan week. `updatedAt` drives "current" vs "past" (GC-32). */
export function coachThreadRepo(db: Db) {
  return {
    async create(input: { title?: string }): Promise<CoachThreadRow> {
      const now = new Date();
      const [row] = await db
        .insert(coachThread)
        .values({
          title: input.title === undefined ? '' : title(input.title),
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return row;
    },

    async get(id: string): Promise<CoachThreadRow | undefined> {
      return (await db.select().from(coachThread).where(eq(coachThread.id, id)).limit(1)).at(0);
    },

    /** Newest activity first. Both bounds optional; with no bounds this is every thread (Weeks). */
    async list(range: { activeFrom?: Date; activeTo?: Date }): Promise<CoachThreadRow[]> {
      const conditions = [
        range.activeFrom ? gte(coachThread.updatedAt, range.activeFrom) : undefined,
        range.activeTo ? lte(coachThread.updatedAt, range.activeTo) : undefined,
      ].filter((c) => c !== undefined);
      return db
        .select()
        .from(coachThread)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(coachThread.updatedAt), desc(coachThread.id));
    },

    /**
     * Deletes the thread. FTS rows for its messages are removed first (the FTS table has no FK), then the
     * thread, whose cascade removes messages and attachments. One transaction, so a failure leaves nothing half-deleted.
     */
    async remove(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.run(
          sql`DELETE FROM coach_message_fts WHERE message_id IN (SELECT id FROM coach_message WHERE threadId = ${id})`
        );
        const deleted = await tx
          .delete(coachThread)
          .where(eq(coachThread.id, id))
          .returning({ id: coachThread.id });
        if (deleted.length === 0) throw new CoachNotFoundError('thread not found');
      });
    },

    async setSummary(id: string, summary: string, summaryTokens: number): Promise<boolean> {
      const changed = await db
        .update(coachThread)
        .set({ summary, summaryTokens })
        .where(eq(coachThread.id, id))
        .returning({ id: coachThread.id });
      return changed.length > 0;
    },

    async rename(id: string, newTitle: string): Promise<boolean> {
      const changed = await db
        .update(coachThread)
        .set({ title: title(newTitle) })
        .where(eq(coachThread.id, id))
        .returning({ id: coachThread.id });
      return changed.length > 0;
    },
  };
}
