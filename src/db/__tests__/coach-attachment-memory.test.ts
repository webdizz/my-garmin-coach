/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachThreadRepo } from '../repos/coach-thread';
import { coachMessageRepo, CoachNotFoundError } from '../repos/coach-message';
import { coachAttachmentRepo } from '../repos/coach-attachment';
import { coachMemoryRepo } from '../repos/coach-memory';
import { CoachInputError } from '../repos/coach-thread';

// Synthetic data only.

async function seedMessage() {
  const db = await createTestDb();
  const thread = await coachThreadRepo(db).create({ title: 'Base phase' });
  const source = await coachThreadRepo(db).create({ title: 'Source' });
  const message = await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Hi' });
  return { db, thread, source, message };
}

describe('coachAttachmentRepo', () => {
  it('attaches a summary to a message and lists it back', async () => {
    const { db, source, message } = await seedMessage();
    const repo = coachAttachmentRepo(db);

    const row = await repo.attach(message.id, {
      kind: 'summary',
      sourceThreadId: source.id,
      tokenEstimate: 40,
    });

    expect(row).toMatchObject({
      messageId: message.id,
      kind: 'summary',
      sourceThreadId: source.id,
      tokenEstimate: 40,
    });
    expect(await repo.listForMessage(message.id)).toEqual([row]);
  });

  it('defaults token estimate to 0 and allows a null source thread', async () => {
    const { db, message } = await seedMessage();
    const row = await coachAttachmentRepo(db).attach(message.id, { kind: 'metrics' });
    expect(row.sourceThreadId).toBeNull();
    expect(row.tokenEstimate).toBe(0);
  });

  it('lists only the attachments of the given message, in insertion order', async () => {
    const { db, thread, message } = await seedMessage();
    const other = await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Other' });
    const repo = coachAttachmentRepo(db);
    const first = await repo.attach(message.id, { kind: 'summary' });
    const second = await repo.attach(message.id, { kind: 'full_thread' });
    await repo.attach(other.id, { kind: 'metrics' });

    expect((await repo.listForMessage(message.id)).map((a) => a.id)).toEqual([first.id, second.id]);
  });

  it('rejects an unknown kind, a negative token estimate, and an unknown message', async () => {
    const { db, message } = await seedMessage();
    const repo = coachAttachmentRepo(db);
    await expect(repo.attach(message.id, { kind: 'bogus' as never })).rejects.toThrow(
      CoachInputError
    );
    await expect(repo.attach(message.id, { kind: 'summary', tokenEstimate: -1 })).rejects.toThrow(
      CoachInputError
    );
    await expect(repo.attach('01NOSUCHMESSAGE0000000000', { kind: 'summary' })).rejects.toThrow(
      CoachNotFoundError
    );
    expect(await db.all(sql`SELECT id FROM message_attachment`)).toEqual([]);
  });
});

describe('coachMemoryRepo', () => {
  it('adds a fact unpinned, with the given source and timestamps', async () => {
    const db = await createTestDb();
    const repo = coachMemoryRepo(db);
    const row = await repo.add({ fact: 'Prefers morning runs', source: 'user' });
    expect(row.id).toHaveLength(26);
    expect(row).toMatchObject({ fact: 'Prefers morning runs', source: 'user', pinned: false });
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it('rejects an empty fact or an unknown source', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    await expect(repo.add({ fact: '   ', source: 'user' })).rejects.toThrow(CoachInputError);
    await expect(repo.add({ fact: 'x', source: 'robot' as never })).rejects.toThrow(
      CoachInputError
    );
  });

  it('lists pinned facts first, then most recently updated', async () => {
    const db = await createTestDb();
    const repo = coachMemoryRepo(db);
    const older = await repo.add({ fact: 'Older fact', source: 'auto' });
    const newer = await repo.add({ fact: 'Newer fact', source: 'auto' });
    const pinned = await repo.add({ fact: 'Pinned fact', source: 'user' });
    await db.run(sql`UPDATE coach_memory SET updatedAt = 1000 WHERE id = ${older.id}`);
    await db.run(sql`UPDATE coach_memory SET updatedAt = 2000 WHERE id = ${newer.id}`);
    await repo.setPinned(pinned.id, true);
    // setPinned bumps updatedAt to now; push it back so only the pinned sort key can put it first.
    await db.run(sql`UPDATE coach_memory SET updatedAt = 500 WHERE id = ${pinned.id}`);

    const listed = await repo.list();
    expect(listed.map((m) => m.id)).toEqual([pinned.id, newer.id, older.id]);
  });

  it('pins and unpins a fact, and reports unknown ids as false', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    const row = await repo.add({ fact: 'Knee niggle is resolved', source: 'user' });
    expect(await repo.setPinned(row.id, true)).toBe(true);
    expect((await repo.list())[0]).toMatchObject({ id: row.id, pinned: true });
    expect(await repo.setPinned(row.id, false)).toBe(true);
    expect((await repo.list())[0]).toMatchObject({ id: row.id, pinned: false });
    expect(await repo.setPinned('01NOSUCHMEMORY0000000000000', true)).toBe(false);
  });

  it('updates the fact text and bumps updatedAt', async () => {
    const db = await createTestDb();
    const repo = coachMemoryRepo(db);
    const row = await repo.add({ fact: 'Old wording', source: 'auto' });
    await db.run(sql`UPDATE coach_memory SET updatedAt = 1000 WHERE id = ${row.id}`);

    expect(await repo.update(row.id, 'New wording')).toBe(true);

    const [after] = await repo.list();
    expect(after.fact).toBe('New wording');
    expect(after.updatedAt.getTime()).toBeGreaterThan(1000);
    expect(await repo.update('01NOSUCHMEMORY0000000000000', 'x')).toBe(false);
  });

  it('removes a fact and reports unknown ids as false', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    const row = await repo.add({ fact: 'Temporary note', source: 'user' });
    expect(await repo.remove(row.id)).toBe(true);
    expect(await repo.list()).toEqual([]);
    expect(await repo.remove(row.id)).toBe(false);
  });
});
