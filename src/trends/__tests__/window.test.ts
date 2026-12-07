import { addDays as dayAddDays } from '@/db/repos/day';
import { addDays, localDay, windowFor } from '../window';

describe('windowFor', () => {
  it('re-exports addDays from the shared day module instead of defining its own', () => {
    expect(addDays).toBe(dayAddDays);
  });

  it("windowFor at 23:30 local on a fixed date includes today's key and no day outside [from, to]", () => {
    // Local components, not an ISO string with Z, so the test holds in any TZ.
    const today = new Date(2026, 11, 5, 23, 30);

    const w = windowFor(today, 7);

    expect(localDay(today)).toBe('2026-12-05');
    expect(w.to).toBe('2026-12-05');
    expect(w.from).toBe('2026-11-29'); // to-6
    expect(w.from <= w.to).toBe(true);
  });

  it('readFrom is to − 27 when days is 7, and from when days is 365', () => {
    const today = new Date(2026, 11, 5, 23, 30);

    const short = windowFor(today, 7);
    expect(short.readFrom).toBe('2026-11-08'); // to-27

    const year = windowFor(today, 365);
    expect(year.from).toBe('2025-12-06'); // to-364
    expect(year.readFrom).toBe(year.from);
  });
});
