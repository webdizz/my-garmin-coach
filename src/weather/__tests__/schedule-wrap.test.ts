/** @jest-environment node */
jest.mock('server-only', () => ({}));

import { fetchSlotBefore } from '../schedule';

describe('fetchSlotBefore', () => {
  it('is one hour earlier', () => {
    expect(fetchSlotBefore({ hour: 9, minute: 30 })).toEqual({ hour: 8, minute: 30 });
  });

  it('wraps past midnight instead of producing hour -1 (bug 5)', () => {
    expect(fetchSlotBefore({ hour: 0, minute: 15 })).toEqual({ hour: 23, minute: 15 });
  });
});
