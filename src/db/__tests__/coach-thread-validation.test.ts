/** @jest-environment node */
import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';
import { coachThreadRepo, CoachInputError, CoachNotFoundError } from '../repos/coach-thread';

// Synthetic data only.

describe('coachThreadRepo title validation', () => {
  it('trims the title on create and rename', async () => {
    const repo = coachThreadRepo(await createTestDb());
    const created = await repo.create({ title: '  Base phase  ' });
    expect(created.title).toBe('Base phase');
    expect(await repo.rename(created.id, '  Build phase  ')).toBe(true);
    expect((await repo.get(created.id))?.title).toBe('Build phase');
  });

  it('stores a supplied title verbatim after trimming, not the empty default', async () => {
    const repo = coachThreadRepo(await createTestDb());
    expect((await repo.create({ title: 'Named' })).title).toBe('Named');
    expect((await repo.create({})).title).toBe('');
  });

  it('accepts a title of exactly 120 characters once trimmed, and rejects 121', async () => {
    const repo = coachThreadRepo(await createTestDb());
    const row = await repo.create({ title: `  ${'t'.repeat(120)}  ` });
    expect(row.title).toHaveLength(120);

    await expect(repo.create({ title: 't'.repeat(121) })).rejects.toThrow(
      'title must be at most 120 characters'
    );
    await expect(repo.rename(row.id, 't'.repeat(121))).rejects.toThrow(
      'title must be at most 120 characters'
    );
  });

  it('rejects a non-string title with a named error', async () => {
    const repo = coachThreadRepo(await createTestDb());
    await expect(repo.create({ title: 7 as never })).rejects.toThrow(CoachInputError);
    await expect(repo.create({ title: 7 as never })).rejects.toThrow('title must be a string');
  });
});

describe('coachThreadRepo range filters', () => {
  async function seedThreeWeeks() {
    const db = await createTestDb();
    const repo = coachThreadRepo(db);
    const early = await repo.create({ title: 'Early' });
    const middle = await repo.create({ title: 'Middle' });
    const late = await repo.create({ title: 'Late' });
    await db.run(sql`UPDATE coach_thread SET updatedAt = 1000 WHERE id = ${early.id}`);
    await db.run(sql`UPDATE coach_thread SET updatedAt = 2000 WHERE id = ${middle.id}`);
    await db.run(sql`UPDATE coach_thread SET updatedAt = 3000 WHERE id = ${late.id}`);
    return { repo, ids: { early: early.id, middle: middle.id, late: late.id } };
  }

  it('applies only the lower bound when only activeFrom is given (inclusive)', async () => {
    const { repo, ids } = await seedThreeWeeks();
    const titles = (await repo.list({ activeFrom: new Date(2000) })).map((t) => t.id);
    expect(titles).toEqual([ids.late, ids.middle]);
  });

  it('applies only the upper bound when only activeTo is given (inclusive)', async () => {
    const { repo, ids } = await seedThreeWeeks();
    const titles = (await repo.list({ activeTo: new Date(2000) })).map((t) => t.id);
    expect(titles).toEqual([ids.middle, ids.early]);
  });

  it('applies both bounds together', async () => {
    const { repo, ids } = await seedThreeWeeks();
    const between = await repo.list({ activeFrom: new Date(1500), activeTo: new Date(2500) });
    expect(between.map((t) => t.id)).toEqual([ids.middle]);
  });

  it('returns every thread, newest first, when no bounds are given', async () => {
    const { repo, ids } = await seedThreeWeeks();
    expect((await repo.list({})).map((t) => t.id)).toEqual([ids.late, ids.middle, ids.early]);
  });
});

describe('coachThreadRepo not-found and missing-id paths', () => {
  it('get returns undefined for an unknown id', async () => {
    expect(await coachThreadRepo(await createTestDb()).get('01NOSUCHTHREAD000000000000')).toBe(
      undefined
    );
  });

  it('remove names the missing thread in its error', async () => {
    const repo = coachThreadRepo(await createTestDb());
    await expect(repo.remove('01NOSUCHTHREAD000000000000')).rejects.toThrow(
      new CoachNotFoundError('thread not found')
    );
  });

  it('setSummary stores the summary and reports unknown ids as false', async () => {
    const repo = coachThreadRepo(await createTestDb());
    const row = await repo.create({ title: 'Summarised' });
    expect(await repo.setSummary(row.id, 'Two easy weeks', 12)).toBe(true);
    const after = await repo.get(row.id);
    expect(after).toMatchObject({ summary: 'Two easy weeks', summaryTokens: 12 });
    expect(await repo.setSummary('01NOSUCHTHREAD000000000000', 'x', 1)).toBe(false);
  });

  it('rename reports unknown ids as false', async () => {
    const repo = coachThreadRepo(await createTestDb());
    expect(await repo.rename('01NOSUCHTHREAD000000000000', 'Renamed')).toBe(false);
  });
});
