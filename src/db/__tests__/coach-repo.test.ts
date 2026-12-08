/** @jest-environment node */
import { eq, sql } from 'drizzle-orm';
import { coachThread, messageAttachment, coachMessage } from '../schema';
import { createTestDb } from '../testing';
import { coachThreadRepo } from '../repos/coach-thread';
import { coachMessageRepo, CoachInputError, CoachNotFoundError } from '../repos/coach-message';

// Synthetic data only.
const OLD_MS = 1_000;

async function backdateThread(db: Awaited<ReturnType<typeof createTestDb>>, id: string) {
  await db.run(sql`UPDATE coach_thread SET updatedAt = ${OLD_MS} WHERE id = ${id}`);
}

describe('coachThreadRepo', () => {
  it('creates a thread with a ULID id, an empty default title and timestamps', async () => {
    const repo = coachThreadRepo(await createTestDb());
    const row = await repo.create({});
    expect(row.id).toHaveLength(26);
    expect(row.title).toBe('');
    expect(row.summary).toBeNull();
    expect(row.summaryTokens).toBe(0);
    expect(row.updatedAt).toBeInstanceOf(Date);
    expect(await repo.get(row.id)).toMatchObject({ id: row.id });
  });

  it('lists threads newest first and filters by an activity range', async () => {
    const db = await createTestDb();
    const repo = coachThreadRepo(db);
    const older = await repo.create({ title: 'Older' });
    const newer = await repo.create({ title: 'Newer' });
    await backdateThread(db, older.id);

    const all = await repo.list({});
    expect(all.map((t) => t.id)).toEqual([newer.id, older.id]);

    const ranged = await repo.list({
      activeFrom: new Date(OLD_MS - 1),
      activeTo: new Date(OLD_MS + 1),
    });
    expect(ranged.map((t) => t.id)).toEqual([older.id]);
  });

  it('breaks equal updatedAt ties by id, newest id first', async () => {
    const db = await createTestDb();
    const repo = coachThreadRepo(db);
    const first = await repo.create({ title: 'First' });
    const second = await repo.create({ title: 'Second' });
    await db.run(sql`UPDATE coach_thread SET updatedAt = ${OLD_MS}`);

    const listed = await repo.list({});
    expect(listed.map((t) => t.id)).toEqual([second.id, first.id]);
  });

  it('renames and sets the summary of a thread, and reports unknown ids as false', async () => {
    const repo = coachThreadRepo(await createTestDb());
    const row = await repo.create({});
    expect(await repo.rename(row.id, 'Base phase')).toBe(true);
    expect(await repo.setSummary(row.id, 'Summary text', 12)).toBe(true);
    expect(await repo.get(row.id)).toMatchObject({
      title: 'Base phase',
      summary: 'Summary text',
      summaryTokens: 12,
    });
    expect(await repo.rename('01NOSUCHTHREAD0000000000000', 'x')).toBe(false);
  });
});

describe('coachThreadRepo.remove', () => {
  it('removes the thread, its messages and their FTS rows, and throws for an unknown id', async () => {
    const db = await createTestDb();
    const threads = coachThreadRepo(db);
    const messages = coachMessageRepo(db);
    const doomed = await threads.create({ title: 'Doomed' });
    const kept = await threads.create({ title: 'Kept' });
    const gone = await messages.append(doomed.id, {
      role: 'user',
      content: 'zebra stride cadence',
    });
    const stay = await messages.append(kept.id, { role: 'user', content: 'zebra intervals' });

    await threads.remove(doomed.id);

    expect(await threads.get(doomed.id)).toBeUndefined();
    expect(await messages.listByThread(doomed.id)).toEqual([]);
    const ftsForGone = await db.all(
      sql`SELECT message_id FROM coach_message_fts WHERE message_id = ${gone.id}`
    );
    expect(ftsForGone).toEqual([]);
    const hits = await db.all<{ message_id: string }>(
      sql`SELECT message_id FROM coach_message_fts WHERE coach_message_fts MATCH 'zebra'`
    );
    expect(hits.map((h) => h.message_id)).toEqual([stay.id]);
    expect(await threads.get(kept.id)).toMatchObject({ id: kept.id });

    await expect(threads.remove('01NOSUCHTHREAD0000000000000')).rejects.toThrow(CoachNotFoundError);
  });
});

describe('coachMessageRepo.append', () => {
  it('appends messages and lists them in insertion order', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const repo = coachMessageRepo(db);

    await repo.append(thread.id, { role: 'user', content: 'How was my week?' });
    await repo.append(thread.id, { role: 'assistant', content: 'Steady load.', tokenCount: 4 });
    await repo.append(thread.id, { role: 'tool', content: '{"ok":true}' });

    const rows = await repo.listByThread(thread.id);
    expect(rows.map((r) => r.role)).toEqual(['user', 'assistant', 'tool']);
    expect(rows[1]).toMatchObject({ content: 'Steady load.', tokenCount: 4 });
  });

  it('orders by createdAt, not insertion order', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const repo = coachMessageRepo(db);
    const early = await repo.append(thread.id, { role: 'user', content: 'first inserted' });
    const late = await repo.append(thread.id, { role: 'assistant', content: 'second inserted' });
    await db.run(sql`UPDATE coach_message SET createdAt = 2000 WHERE id = ${early.id}`);
    await db.run(sql`UPDATE coach_message SET createdAt = 1000 WHERE id = ${late.id}`);

    const rows = await repo.listByThread(thread.id);
    expect(rows.map((r) => r.id)).toEqual([late.id, early.id]);
  });

  it('breaks equal createdAt ties by ULID order, which keeps insertion order', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const repo = coachMessageRepo(db);
    const a = await repo.append(thread.id, { role: 'user', content: 'tie one' });
    const b = await repo.append(thread.id, { role: 'assistant', content: 'tie two' });
    const c = await repo.append(thread.id, { role: 'user', content: 'tie three' });
    await db.run(sql`UPDATE coach_message SET createdAt = 3000 WHERE threadId = ${thread.id}`);

    const rows = await repo.listByThread(thread.id);
    expect(rows.map((r) => r.id)).toEqual([a.id, b.id, c.id]);
    expect(rows.map((r) => r.id)).toEqual([a.id, b.id, c.id].slice().sort());
  });

  it('bumps the thread updatedAt on append', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    await backdateThread(db, thread.id);

    await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Hello' });

    const after = await coachThreadRepo(db).get(thread.id);
    expect(after?.updatedAt.getTime()).toBeGreaterThan(OLD_MS);
  });

  it('writes the FTS row for the message in the same call, joinable back to its thread', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const message = await coachMessageRepo(db).append(thread.id, {
      role: 'user',
      content: 'easy run felt heavy',
    });

    const hits = await db.all<{ message_id: string; thread_id: string }>(
      sql`SELECT f.message_id AS message_id, m.threadId AS thread_id
          FROM coach_message_fts f
          JOIN coach_message m ON m.id = f.message_id
          WHERE coach_message_fts MATCH 'heavy'`
    );
    expect(hits).toEqual([{ message_id: message.id, thread_id: thread.id }]);
  });

  it('stores tool calls and cited metrics as JSON', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const cited = [{ metric: 'rhr', value: 52, unit: 'bpm', from: '2030-03-01', to: '2030-03-07' }];
    const row = await coachMessageRepo(db).append(thread.id, {
      role: 'assistant',
      content: 'Resting HR is stable.',
      toolCalls: [{ name: 'getSeries' }],
      citedMetrics: cited,
    });
    expect(row.toolCalls).toEqual([{ name: 'getSeries' }]);
    expect(row.citedMetrics).toEqual(cited);
  });

  it('allows empty content on a tool-calling assistant turn, but not on a user turn', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const repo = coachMessageRepo(db);
    const call = await repo.append(thread.id, {
      role: 'assistant',
      content: '',
      toolCalls: [{ name: 'get_hrv', args: { days: 7 } }],
    });
    expect(call).toMatchObject({ role: 'assistant', content: '' });
    await expect(repo.append(thread.id, { role: 'user', content: '' })).rejects.toThrow(
      CoachInputError
    );
    expect(await repo.listByThread(thread.id)).toHaveLength(1);
  });

  it('rejects an unknown role or empty content without writing anything', async () => {
    const db = await createTestDb();
    const thread = await coachThreadRepo(db).create({});
    const repo = coachMessageRepo(db);
    await expect(repo.append(thread.id, { role: 'robot' as never, content: 'hi' })).rejects.toThrow(
      CoachInputError
    );
    await expect(repo.append(thread.id, { role: 'user', content: '   ' })).rejects.toThrow(
      CoachInputError
    );
    expect(await repo.listByThread(thread.id)).toEqual([]);
  });

  it('refuses an unknown thread and writes no message or FTS row', async () => {
    const db = await createTestDb();
    const repo = coachMessageRepo(db);
    await expect(
      repo.append('01NOSUCHTHREAD0000000000000', { role: 'user', content: 'orphan' })
    ).rejects.toThrow(CoachNotFoundError);
    const fts = await db.all(sql`SELECT message_id FROM coach_message_fts`);
    expect(fts).toEqual([]);
  });
});

describe('cascade delete', () => {
  it('removes an attachment when its message is deleted, and keeps its source thread', async () => {
    const db = await createTestDb();
    const threads = coachThreadRepo(db);
    const thread = await threads.create({});
    const source = await threads.create({ title: 'Source' });
    const message = await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Hi' });
    await db.insert(messageAttachment).values({
      messageId: message.id,
      kind: 'summary',
      sourceThreadId: source.id,
      tokenEstimate: 40,
    });

    await db.delete(coachMessage).where(eq(coachMessage.id, message.id));

    expect(await db.select().from(messageAttachment)).toEqual([]);
    expect(await threads.get(source.id)).toMatchObject({ id: source.id });
  });

  it('removes an attachment when its source thread is deleted, and keeps its message', async () => {
    const db = await createTestDb();
    const threads = coachThreadRepo(db);
    const thread = await threads.create({});
    const source = await threads.create({ title: 'Source' });
    const message = await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Hi' });
    await db.insert(messageAttachment).values({
      messageId: message.id,
      kind: 'summary',
      sourceThreadId: source.id,
      tokenEstimate: 40,
    });

    await db.delete(coachThread).where(eq(coachThread.id, source.id));

    expect(await db.select().from(messageAttachment)).toEqual([]);
    expect(await db.select().from(coachMessage)).toHaveLength(1);
  });
});
