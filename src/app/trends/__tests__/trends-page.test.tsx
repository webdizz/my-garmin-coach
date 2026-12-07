/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { vo2maxReading } from '@/db/schema';
import { activityRepo } from '@/db/repos/activity';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { addDays, localDay } from '@/trends/window';
import TrendsPage from '../page';
import { TrendsBody } from '../trends-body';

const dbRef: { db?: Db } = {};
const db = (): Db => {
  if (!dbRef.db) throw new Error('test db not ready');
  return dbRef.db;
};
jest.mock('server-only', () => ({}));
// jsdom has no Request global, so next/server cannot load here; connection() is a no-op in tests.
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));
const failRange = { on: false };
const failLoad = { on: false };
jest.mock('@/db/repos/series', () => {
  const actual = jest.requireActual<typeof import('@/db/repos/series')>('@/db/repos/series');
  return {
    ...actual,
    activityLoadQuery: (...args: Parameters<typeof actual.activityLoadQuery>) =>
      failLoad.on ? Promise.reject(new Error('boom')) : actual.activityLoadQuery(...args),
    seriesRepo: (db: Db) => {
      const repo = actual.seriesRepo(db);
      return {
        ...repo,
        hrv: (...args: Parameters<typeof repo.hrv>) =>
          failRange.on ? Promise.reject(new Error('boom')) : repo.hrv(...args),
      };
    },
  };
});

/** Synthetic HRV rows for the last `count` local days, ending today. */
async function seed(db: Db, count: number) {
  const today = localDay(new Date());
  const repo = dailyMetricRepo(db);
  for (let i = 0; i < count; i++) {
    await repo.upsert(addDays(today, -i), { hrvLastNight: 50 + (i % 5) });
  }
}

beforeEach(async () => {
  dbRef.db = await createTestDb();
  failRange.on = false;
  failLoad.on = false;
});

describe('Trends page', () => {
  it('renders a synchronous shell with the title', () => {
    render(<TrendsPage searchParams={Promise.resolve({})} />);
    expect(screen.getByRole('heading', { name: 'Trends' })).toBeInTheDocument();
  });

  it('defaults to the 30D range', async () => {
    await seed(db(), 1);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('link', { name: '30D' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'HRV, last 30 days' })).toBeInTheDocument();
  });

  it('renders the HRV card with a TrendChart and its touch readout', async () => {
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('img', { name: 'HRV, last 30 days' })).toBeInTheDocument();
    expect(screen.getAllByTestId('trend-readout').length).toBeGreaterThan(0);
  });

  it('honours a valid range in the URL', async () => {
    await dailyMetricRepo(db()).upsert(localDay(new Date()), { restingHr: 55 });
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '7d' }) }));
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'Resting HR, last 7 days' })).toBeInTheDocument();
  });

  it('falls back to 30D for an unknown range', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: 'bogus' }) }));
    expect(screen.getByRole('link', { name: '30D' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the first value when the range parameter is repeated', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: ['7d', '90d'] }) }));
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('aria-current', 'page');
  });

  it('lists the sample activities', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('Tempo intervals')).toBeInTheDocument();
  });

  it('shows coverage from stored rows for a fully seeded 30-day window', async () => {
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/30 of 30 days with readings/)).toBeInTheDocument();
  });

  it('shows coverage over 180 days when 6M is selected', async () => {
    await seed(db(), 40);
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '180d' }) }));
    expect(screen.getByRole('img', { name: 'HRV, last 180 days' })).toBeInTheDocument();
    expect(screen.getByText(/40 of 180 days with readings/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '6M' })).toHaveAttribute('aria-current', 'page');
  });

  it('links each range by its key, with the 6M label for 180D', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('link', { name: '6M' })).toHaveAttribute('href', '/trends?range=180D');
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('href', '/trends?range=7D');
    expect(screen.queryByRole('link', { name: '1Y' })).not.toBeInTheDocument();
  });

  it('shows no mock HRV headline or normal-range caption', async () => {
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText(/48 ms/)).not.toBeInTheDocument();
    expect(screen.queryByText(/45–58/)).not.toBeInTheDocument();
  });

  it('shows the latest reading and the band caption from stored rows', async () => {
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Latest 50 ms · /)).toBeInTheDocument();
    expect(
      screen.getByText(/Shaded band: your 28-day normal range, .* ms \(from 28 readings\)/)
    ).toBeInTheDocument();
  });

  it('explains the missing band when fewer than 14 readings exist', async () => {
    await seed(db(), 5);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText('Normal range needs 14 HRV readings in the last 28 days (5 so far).')
    ).toBeInTheDocument();
  });

  it('shows no latest readout when there are no readings', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText(/Latest /)).not.toBeInTheDocument();
    expect(screen.getByText(/0 of 30 days with readings/)).toBeInTheDocument();
  });

  it('shows the HRV error text and keeps the other cards when the read fails', async () => {
    failRange.on = true;
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('HRV not available right now')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'HRV, last 30 days' })).not.toBeInTheDocument();
    expect(screen.getByText('VO₂max')).toBeInTheDocument();
    expect(screen.getByText('Training load')).toBeInTheDocument();
    expect(screen.getByText('Resting HR')).toBeInTheDocument();
  });

  it('shows the empty text and coverage, and no chart, when no non-null readings exist', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('No HRV readings in this range yet')).toBeInTheDocument();
    expect(screen.getByText(/0 of 30 days with readings/)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'HRV, last 30 days' })).not.toBeInTheDocument();
  });

  it('keeps the HRV, VO2max and resting HR cards when only the load read fails', async () => {
    failLoad.on = true;
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('Training load not available right now')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'HRV, last 30 days' })).toBeInTheDocument();
    expect(screen.getByText('VO₂max')).toBeInTheDocument();
    expect(screen.getByText('Resting HR')).toBeInTheDocument();
  });

  it('renders 6M over a 120-day fixture without error', async () => {
    await seed(db(), 120);
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '180D' }) }));
    expect(screen.getByRole('img', { name: 'HRV, last 180 days' })).toBeInTheDocument();
    expect(screen.queryByText(/not available right now/)).not.toBeInTheDocument();
  });

  it('notes that the load chart shows 90 days when 6M is selected', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '180D' }) }));
    expect(screen.getByText(/Training load shows the last 90 days/)).toBeInTheDocument();
  });

  it('has no 90-day load note on 30D', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText(/Training load shows the last 90 days/)).not.toBeInTheDocument();
  });

  it('shows no mock VO2max, load or resting HR headline', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText(/ratio 1\.12/)).not.toBeInTheDocument();
    expect(screen.queryByText(/productive/)).not.toBeInTheDocument();
    expect(screen.queryByText(/54 bpm/)).not.toBeInTheDocument();
    expect(screen.queryByText(/▲ 1\.0/)).not.toBeInTheDocument();
  });

  it('draws VO2max, load and resting HR charts from stored rows and names the sports', async () => {
    const today = localDay(new Date());
    for (let i = 0; i < 30; i++) {
      const date = addDays(today, -i);
      await dailyMetricRepo(db()).upsert(date, { restingHr: 52 + (i % 3) });
      await activityRepo(db()).upsert(`a${i}`, { date, trainingLoad: 60 + i });
    }
    await db()
      .insert(vo2maxReading)
      .values([
        { date: today, vo2Max: 52, sport: 'running' },
        { date: addDays(today, -1), vo2Max: 48, sport: 'cycling' },
      ]);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('img', { name: 'VO2max, last 30 days' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Training load, last 30 days' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Resting HR, last 30 days' })).toBeInTheDocument();
    expect(screen.getByText(/running/)).toBeInTheDocument();
  });
});
