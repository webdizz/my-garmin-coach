/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachThreadRepo } from '../repos/coach-thread';
import { coachMessageRepo, CoachInputError, CoachNotFoundError } from '../repos/coach-message';

// Synthetic data only.

async function seedThread() {
  const db = await createTestDb();
  const thread = await coachThreadRepo(db).create({ title: 'Validation' });
  return { db, thread, messages: coachMessageRepo(db) };
}

describe('coachMessageRepo content validation', () => {
  it('trims content before storing it', async () => {
    const { thread, messages } = await seedThread();
    const row = await messages.append(thread.id, { role: 'user', content: '  Easy run?  ' });
    expect(row.content).toBe('Easy run?');
  });

  it('names a missing or whitespace-only content in the error', async () => {
    const { thread, messages } = await seedThread();
    await expect(messages.append(thread.id, { role: 'user', content: '  ' })).rejects.toThrow(
      'content is required'
    );
    await expect(messages.append(thread.id, { role: 'user', content: 5 as never })).rejects.toThrow(
      CoachInputError
    );
  });

  it('accepts content of exactly 20000 characters once trimmed, and rejects 20001', async () => {
    const { thread, messages } = await seedThread();
    const row = await messages.append(thread.id, {
      role: 'user',
      content: `  ${'m'.repeat(20_000)}  `,
    });
    expect(row.content).toHaveLength(20_000);
    await expect(
      messages.append(thread.id, { role: 'user', content: 'm'.repeat(20_001) })
    ).rejects.toThrow('content must be at most 20000 characters');
  });

  it('names the unknown role in the error', async () => {
    const { thread, messages } = await seedThread();
    await expect(
      messages.append(thread.id, { role: 'robot' as never, content: 'x' })
    ).rejects.toThrow('role is not a known coach role');
  });

  it('allows empty content only on assistant or tool turns that carry tool calls', async () => {
    const { thread, messages } = await seedThread();
    const toolCalls = [{ name: 'lookup' }];

    await expect(
      messages.append(thread.id, { role: 'assistant', content: '', toolCalls })
    ).resolves.toMatchObject({ role: 'assistant', content: '' });
    await expect(
      messages.append(thread.id, { role: 'tool', content: '', toolCalls })
    ).resolves.toMatchObject({ role: 'tool', content: '' });

    await expect(messages.append(thread.id, { role: 'assistant', content: '' })).rejects.toThrow(
      'content is required'
    );
    await expect(messages.append(thread.id, { role: 'tool', content: '' })).rejects.toThrow(
      'content is required'
    );
    await expect(
      messages.append(thread.id, { role: 'user', content: '', toolCalls })
    ).rejects.toThrow('content is required');
  });

  it('keeps the empty-content exception off a null tool-call value', async () => {
    const { thread, messages } = await seedThread();
    await expect(
      messages.append(thread.id, { role: 'assistant', content: '', toolCalls: null })
    ).rejects.toThrow('content is required');
  });
});

describe('coachMessageRepo token counts and thread checks', () => {
  it('defaults the token count to 0 and accepts an explicit 0', async () => {
    const { thread, messages } = await seedThread();
    expect((await messages.append(thread.id, { role: 'user', content: 'a' })).tokenCount).toBe(0);
    expect(
      (await messages.append(thread.id, { role: 'user', content: 'b', tokenCount: 0 })).tokenCount
    ).toBe(0);
  });

  it('rejects a negative or fractional token count with a named error', async () => {
    const { db, thread, messages } = await seedThread();
    await expect(
      messages.append(thread.id, { role: 'user', content: 'a', tokenCount: -1 })
    ).rejects.toThrow('tokenCount must be a non-negative integer');
    await expect(
      messages.append(thread.id, { role: 'user', content: 'a', tokenCount: 2.5 })
    ).rejects.toThrow('tokenCount must be a non-negative integer');
    expect(await db.all(sql`SELECT id FROM coach_message`)).toEqual([]);
  });

  it('names the missing thread in the not-found error', async () => {
    const { messages } = await seedThread();
    await expect(
      messages.append('01NOSUCHTHREAD000000000000', { role: 'user', content: 'a' })
    ).rejects.toThrow(new CoachNotFoundError('thread not found'));
  });
});

describe('coachMessageRepo.search query building', () => {
  it('matches terms that are not adjacent in the message (each word is its own term)', async () => {
    const { thread, messages } = await seedThread();
    await messages.append(thread.id, { role: 'user', content: 'alpha quietly followed by beta' });
    const hits = await messages.search('alpha beta', 10);
    expect(hits).toHaveLength(1);
  });

  it('ignores leading, trailing and repeated whitespace in the query', async () => {
    const { thread, messages } = await seedThread();
    await messages.append(thread.id, { role: 'user', content: 'tempo session outline' });
    expect(await messages.search('   tempo    session   ', 10)).toHaveLength(1);
    expect(await messages.search('\t\n tempo \t', 10)).toHaveLength(1);
  });

  it('escapes an embedded double quote instead of stripping it', async () => {
    const { thread, messages } = await seedThread();
    await messages.append(thread.id, { role: 'user', content: 'split x a b y into two' });
    await messages.append(thread.id, { role: 'user', content: 'joined ab token only' });
    const hits = await messages.search('a"b', 10);
    expect(hits).toHaveLength(1);
    expect(hits[0].snippet).toContain('[a b]');
  });

  it('accepts a limit of exactly 100 and rejects 101', async () => {
    const { messages } = await seedThread();
    await expect(messages.search('x', 100)).resolves.toEqual([]);
    await expect(messages.search('x', 101)).rejects.toThrow(
      'limit must be an integer from 1 to 100'
    );
  });

  it('accepts a limit of exactly 1', async () => {
    const { thread, messages } = await seedThread();
    await messages.append(thread.id, { role: 'user', content: 'recovery week note' });
    await messages.append(thread.id, { role: 'user', content: 'recovery week again' });
    expect(await messages.search('recovery', 1)).toHaveLength(1);
  });
});

describe('coachMessageRepo.listByThread', () => {
  it('lists an empty thread as an empty array', async () => {
    const { thread, messages } = await seedThread();
    expect(await messages.listByThread(thread.id)).toEqual([]);
  });
});
