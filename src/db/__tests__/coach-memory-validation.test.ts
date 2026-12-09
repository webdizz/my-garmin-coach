/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachMemoryRepo } from '../repos/coach-memory';
import { CoachInputError } from '../repos/coach-thread';

// Synthetic data only.

describe('coachMemoryRepo input validation', () => {
  it('trims the fact before storing it', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    const row = await repo.add({ fact: '   Tapering for 10k  ', source: 'user' });
    expect(row.fact).toBe('Tapering for 10k');
  });

  it('names the missing fact in the error', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    await expect(repo.add({ fact: '   ', source: 'user' })).rejects.toThrow(
      new CoachInputError('fact is required')
    );
    await expect(repo.add({ fact: 42 as never, source: 'user' })).rejects.toThrow(
      'fact is required'
    );
  });

  it('accepts a fact of exactly 500 characters and rejects 501', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    const atLimit = 'a'.repeat(500);
    const row = await repo.add({ fact: atLimit, source: 'user' });
    expect(row.fact).toHaveLength(500);

    await expect(repo.add({ fact: 'a'.repeat(501), source: 'user' })).rejects.toThrow(
      'fact must be at most 500 characters'
    );
  });

  it('measures the length limit after trimming', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    const padded = `  ${'b'.repeat(500)}  `;
    const row = await repo.add({ fact: padded, source: 'auto' });
    expect(row.fact).toBe('b'.repeat(500));
  });

  it('names the unknown source in the error', async () => {
    const repo = coachMemoryRepo(await createTestDb());
    await expect(repo.add({ fact: 'x', source: 'robot' as never })).rejects.toThrow(
      'source is not a known memory source'
    );
    await expect(repo.add({ fact: 'x', source: undefined as never })).rejects.toThrow(
      CoachInputError
    );
  });

  it('rejects an invalid update and leaves the stored fact unchanged', async () => {
    const db = await createTestDb();
    const repo = coachMemoryRepo(db);
    const row = await repo.add({ fact: 'Keep me', source: 'user' });

    await expect(repo.update(row.id, '  ')).rejects.toThrow('fact is required');
    await expect(repo.update(row.id, 'c'.repeat(501))).rejects.toThrow(
      'fact must be at most 500 characters'
    );
    const [after] = await repo.list();
    expect(after.fact).toBe('Keep me');
    expect(await db.all(sql`SELECT COUNT(*) AS n FROM coach_memory`)).toEqual([{ n: 1 }]);
  });

  it('lists an empty table as an empty array', async () => {
    expect(await coachMemoryRepo(await createTestDb()).list()).toEqual([]);
  });
});
