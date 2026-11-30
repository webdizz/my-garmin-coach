/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { getTodayOptions, LIBRARY_EMPTY_NOTE } from '../state';

// Synthetic data only: an empty database, fixed clock.
jest.mock('server-only', () => ({}));

describe('getTodayOptions', () => {
  it('with no history gives rest and one explore, with the library note', async () => {
    const db = await createTestDb();
    const state = await getTodayOptions(db, { now: new Date(2030, 2, 10, 9, 0, 0) });
    expect(state.asOf).toBe('2030-03-10');
    expect(state.options.map((o) => o.source).sort()).toEqual(['explore', 'rest']);
    expect(state.note).toBe(LIBRARY_EMPTY_NOTE);
    expect(state.options.filter((o) => o.source === 'explore')).toHaveLength(1);
  });
});
