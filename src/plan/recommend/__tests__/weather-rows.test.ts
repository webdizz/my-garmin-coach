/** @jest-environment node */
jest.mock('server-only', () => ({}));

import { DEFAULT_WEATHER_LIMITS } from '@/db/repos/plan-rules';
import { WEATHER_MAX_AGE_MS, weatherFromRows } from '../state';

const now = new Date(2030, 2, 10, 12, 0, 0);
const row = (date: string, fetchedAt: Date) => ({
  date,
  tempMinC: 5,
  tempMaxC: 15,
  precipMm: 0,
  precipProbPct: 10,
  windMaxKph: 10,
  fetchedAt,
});

describe('weatherFromRows', () => {
  it('picks today and tomorrow by local day', () => {
    const w = weatherFromRows(
      [row('2030-03-10', now), row('2030-03-11', now)],
      DEFAULT_WEATHER_LIMITS,
      now
    );
    expect(w.today?.date).toBe('2030-03-10');
    expect(w.tomorrow?.date).toBe('2030-03-11');
  });

  it('a row older than 24 hours counts as missing', () => {
    const old = new Date(now.getTime() - WEATHER_MAX_AGE_MS - 1);
    const w = weatherFromRows([row('2030-03-10', old)], DEFAULT_WEATHER_LIMITS, now);
    expect(w.today).toBeNull();
  });

  it('a row exactly 24 hours old is still used', () => {
    const edge = new Date(now.getTime() - WEATHER_MAX_AGE_MS);
    const w = weatherFromRows([row('2030-03-10', edge)], DEFAULT_WEATHER_LIMITS, now);
    expect(w.today).not.toBeNull();
  });
});
