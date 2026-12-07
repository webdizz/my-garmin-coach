import { sql } from 'drizzle-orm';
import { createTestDb } from '../testing';

describe('schema indexes', () => {
  it('indexes activity by (date, startTime) in that order', async () => {
    const db = await createTestDb();
    const res = await db.all<{ name: string }>(
      sql`SELECT name FROM pragma_index_info('activity_start_time_idx') ORDER BY seqno`
    );
    expect(res.map((r) => r.name)).toEqual(['date', 'startTime']);
  });
});
