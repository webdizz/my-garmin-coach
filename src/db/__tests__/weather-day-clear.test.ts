/** @jest-environment node */
import { createTestDb } from '../testing';
import { weatherDayRepo } from '../repos/weather-day';

const day = (date: string) => ({
  date,
  tempMinC: 4,
  tempMaxC: 14,
  precipMm: 0,
  precipProbPct: 20,
  windMaxKph: 18,
  fetchedAt: new Date('2030-03-10T08:00:00Z'),
});

describe('weatherDayRepo.clear', () => {
  it('removes every stored day', async () => {
    const repo = weatherDayRepo(await createTestDb());
    await repo.upsert([day('2030-03-10'), day('2030-03-11')]);
    await repo.clear();
    expect(await repo.range('2030-03-01', '2030-03-31')).toEqual([]);
    expect(await repo.latestFetchedAt()).toBeUndefined();
  });
});
