import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';

describe('coach schema (GC-32)', () => {
  it('creates the coach tables with the spec columns', async () => {
    const db = await createTestDb();
    const columnsOf = async (table: string) =>
      (await db.all<{ name: string }>(sql`SELECT name FROM pragma_table_info(${table})`)).map(
        (r) => r.name
      );

    expect(await columnsOf('coach_thread')).toEqual(
      expect.arrayContaining(['id', 'title', 'summary', 'summaryTokens', 'createdAt', 'updatedAt'])
    );
    expect(await columnsOf('coach_message')).toEqual(
      expect.arrayContaining([
        'id',
        'threadId',
        'role',
        'content',
        'tokenCount',
        'toolCalls',
        'citedMetrics',
        'createdAt',
      ])
    );
    expect(await columnsOf('message_attachment')).toEqual(
      expect.arrayContaining(['id', 'messageId', 'kind', 'sourceThreadId', 'tokenEstimate'])
    );
    expect(await columnsOf('coach_memory')).toEqual(
      expect.arrayContaining(['id', 'fact', 'source', 'pinned', 'createdAt', 'updatedAt'])
    );
  });

  it('creates coach_message_fts as a queryable FTS5 table', async () => {
    const db = await createTestDb();
    const [master] = await db.all<{ sql: string }>(
      sql`SELECT sql FROM sqlite_master WHERE name = 'coach_message_fts'`
    );
    expect(master.sql).toMatch(/fts5/i);

    await db.run(
      sql`INSERT INTO coach_message_fts (message_id, content) VALUES ('msg-1', 'easy run felt heavy')`
    );
    const hits = await db.all<{ message_id: string }>(
      sql`SELECT message_id FROM coach_message_fts WHERE coach_message_fts MATCH 'heavy'`
    );
    expect(hits.map((h) => h.message_id)).toEqual(['msg-1']);
  });
});
