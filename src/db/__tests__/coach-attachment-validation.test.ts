/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachThreadRepo } from '../repos/coach-thread';
import { coachMessageRepo, CoachNotFoundError } from '../repos/coach-message';
import { coachAttachmentRepo } from '../repos/coach-attachment';

// Synthetic data only.

async function seedMessage() {
  const db = await createTestDb();
  const thread = await coachThreadRepo(db).create({ title: 'Validation' });
  const message = await coachMessageRepo(db).append(thread.id, { role: 'user', content: 'Hi' });
  return { db, message };
}

describe('coachAttachmentRepo validation', () => {
  it('names the unknown kind in the error and stores nothing', async () => {
    const { db, message } = await seedMessage();
    await expect(
      coachAttachmentRepo(db).attach(message.id, { kind: 'bogus' as never })
    ).rejects.toThrow('kind is not a known attachment kind');
    expect(await db.all(sql`SELECT id FROM message_attachment`)).toEqual([]);
  });

  it('accepts a token estimate of exactly zero', async () => {
    const { db, message } = await seedMessage();
    const row = await coachAttachmentRepo(db).attach(message.id, {
      kind: 'summary',
      tokenEstimate: 0,
    });
    expect(row.tokenEstimate).toBe(0);
  });

  it('rejects a fractional or negative token estimate with a named error', async () => {
    const { db, message } = await seedMessage();
    const repo = coachAttachmentRepo(db);
    await expect(repo.attach(message.id, { kind: 'summary', tokenEstimate: 1.5 })).rejects.toThrow(
      'tokenEstimate must be a non-negative integer'
    );
    await expect(repo.attach(message.id, { kind: 'summary', tokenEstimate: -3 })).rejects.toThrow(
      'tokenEstimate must be a non-negative integer'
    );
  });

  it('names the missing message in the not-found error', async () => {
    const { db } = await seedMessage();
    await expect(
      coachAttachmentRepo(db).attach('01NOSUCHMESSAGE0000000000', { kind: 'summary' })
    ).rejects.toThrow(new CoachNotFoundError('message not found'));
  });

  it('treats an explicit null source thread as no source', async () => {
    const { db, message } = await seedMessage();
    const row = await coachAttachmentRepo(db).attach(message.id, {
      kind: 'metrics',
      sourceThreadId: null,
    });
    expect(row.sourceThreadId).toBeNull();
    expect(row).toMatchObject({ kind: 'metrics', tokenEstimate: 0 });
  });

  it('lists an unattached message as an empty array', async () => {
    const { db, message } = await seedMessage();
    expect(await coachAttachmentRepo(db).listForMessage(message.id)).toEqual([]);
  });
});
