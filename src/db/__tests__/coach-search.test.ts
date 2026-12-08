/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachThreadRepo } from '../repos/coach-thread';
import { coachMessageRepo, CoachInputError } from '../repos/coach-message';

// Synthetic data only.

async function seed() {
  const db = await createTestDb();
  const threads = coachThreadRepo(db);
  const messages = coachMessageRepo(db);
  const alpha = await threads.create({ title: 'Alpha' });
  const beta = await threads.create({ title: 'Beta' });
  const m1 = await messages.append(alpha.id, {
    role: 'user',
    content: 'my zebra stride cadence dropped on hills',
  });
  const m2 = await messages.append(beta.id, {
    role: 'assistant',
    content: 'easy zebra intervals next week',
  });
  return { db, threads, messages, alpha, beta, m1, m2 };
}

describe('coachMessageRepo.search', () => {
  it('finds appended text and returns message id, thread id and a snippet', async () => {
    const { messages, alpha, m1 } = await seed();

    const hits = await messages.search('cadence', 10);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ messageId: m1.id, threadId: alpha.id });
    expect(hits[0].snippet).toContain('[cadence]');
  });

  it('returns hits across threads, limited to the requested count', async () => {
    const { messages, m1, m2 } = await seed();

    const all = await messages.search('zebra', 10);
    expect(all.map((h) => h.messageId).sort()).toEqual([m1.id, m2.id].sort());

    const limited = await messages.search('zebra', 1);
    expect(limited).toHaveLength(1);
  });

  it('returns nothing for empty or whitespace-only input', async () => {
    const { messages } = await seed();
    expect(await messages.search('', 10)).toEqual([]);
    expect(await messages.search('   ', 10)).toEqual([]);
  });

  it.each([
    ['a double quote', 'say "hello'],
    ['a lone quote', '"'],
    ['an asterisk prefix', 'zeb*'],
    ['a leading minus', '-zebra'],
    ['a colon', 'zebra:cadence'],
    ['an FTS keyword', 'zebra AND OR NOT'],
    ['parentheses', '(zebra'],
  ])('does not throw on %s', async (_label, query) => {
    const { messages } = await seed();
    await expect(messages.search(query, 10)).resolves.toBeInstanceOf(Array);
  });

  it('treats an injection-style query as literal text, not as FTS or SQL syntax', async () => {
    const { messages } = await seed();
    expect(await messages.search('" OR 1=1 --', 10)).toEqual([]);
    expect(await messages.search('zebra" OR 1=1 --', 10)).toEqual([]);
  });

  it('a user-typed double-quoted phrase still matches its words', async () => {
    const { messages, m1 } = await seed();
    const hits = await messages.search('"zebra stride"', 10);
    expect(hits.map((h) => h.messageId)).toEqual([m1.id]);
  });

  it('no longer finds a message after its thread is deleted through the repo', async () => {
    const { db, threads, messages, alpha, m2 } = await seed();

    await threads.remove(alpha.id);

    const hits = await messages.search('zebra', 10);
    expect(hits.map((h) => h.messageId)).toEqual([m2.id]);
    const orphan = await db.all(
      sql`SELECT message_id FROM coach_message_fts WHERE message_id = ${alpha.id}`
    );
    expect(orphan).toEqual([]);
  });

  it('rejects a non-positive or non-integer limit', async () => {
    const { messages } = await seed();
    await expect(messages.search('zebra', 0)).rejects.toThrow(CoachInputError);
    await expect(messages.search('zebra', 1.5)).rejects.toThrow(CoachInputError);
  });
});
