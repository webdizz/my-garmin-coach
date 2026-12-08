import { desc, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { coachMemory, MEMORY_SOURCES, type CoachMemoryRow } from '../schema';
import { CoachInputError } from './coach-thread';

const MAX_FACT = 500;

function fact(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new CoachInputError('fact is required');
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_FACT) {
    throw new CoachInputError(`fact must be at most ${MAX_FACT} characters`);
  }
  return trimmed;
}

function source(value: unknown): (typeof MEMORY_SOURCES)[number] {
  if (typeof value !== 'string' || !(MEMORY_SOURCES as readonly string[]).includes(value)) {
    throw new CoachInputError('source is not a known memory source');
  }
  return value as (typeof MEMORY_SOURCES)[number];
}

/** Facts the coach remembers across threads. Pinned first, then most recently updated. */
export function coachMemoryRepo(db: Db) {
  return {
    async add(input: {
      fact: string;
      source: (typeof MEMORY_SOURCES)[number];
    }): Promise<CoachMemoryRow> {
      const now = new Date();
      const [row] = await db
        .insert(coachMemory)
        .values({
          fact: fact(input.fact),
          source: source(input.source),
          pinned: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return row;
    },

    async list(): Promise<CoachMemoryRow[]> {
      return db
        .select()
        .from(coachMemory)
        .orderBy(desc(coachMemory.pinned), desc(coachMemory.updatedAt), desc(coachMemory.id));
    },

    async setPinned(id: string, pinned: boolean): Promise<boolean> {
      const changed = await db
        .update(coachMemory)
        .set({ pinned, updatedAt: new Date() })
        .where(eq(coachMemory.id, id))
        .returning({ id: coachMemory.id });
      return changed.length > 0;
    },

    async update(id: string, newFact: string): Promise<boolean> {
      const changed = await db
        .update(coachMemory)
        .set({ fact: fact(newFact), updatedAt: new Date() })
        .where(eq(coachMemory.id, id))
        .returning({ id: coachMemory.id });
      return changed.length > 0;
    },

    async remove(id: string): Promise<boolean> {
      const deleted = await db
        .delete(coachMemory)
        .where(eq(coachMemory.id, id))
        .returning({ id: coachMemory.id });
      return deleted.length > 0;
    },
  };
}
