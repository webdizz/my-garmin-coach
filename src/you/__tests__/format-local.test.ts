import { formatLocal } from '../format';

describe('formatLocal', () => {
  it('names a missing instant as never', () => {
    expect(formatLocal(null)).toBe('never');
  });

  it('formats an instant as a short day, month and time, not as a raw ISO or numeric date', () => {
    expect(formatLocal('2030-03-10T09:31:00.000Z')).toMatch(/^\d{2} Mar, \d{2}:\d{2}$/);
  });
});
