/** @jest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { vo2maxReading } from '@/db/schema';
import { activityRepo } from '@/db/repos/activity';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { trainingLoad } from '@/metrics/load';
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
const failVo2 = { on: false };
const failRhr = { on: false };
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

jest.mock('@/trends/load-vo2max', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-vo2max')>('@/trends/load-vo2max');
  return {
    ...actual,
    loadVo2maxSeries: (...args: Parameters<typeof actual.loadVo2maxSeries>) =>
      failVo2.on
        ? Promise.resolve({ status: 'error' } as Awaited<
            ReturnType<typeof actual.loadVo2maxSeries>
          >)
        : actual.loadVo2maxSeries(...args),
  };
});
jest.mock('@/trends/load-resting-hr', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-resting-hr')>(
    '@/trends/load-resting-hr'
  );
  return {
    ...actual,
    loadRestingHrSeries: (...args: Parameters<typeof actual.loadRestingHrSeries>) =>
      failRhr.on
        ? Promise.resolve({ status: 'error' } as Awaited<
            ReturnType<typeof actual.loadRestingHrSeries>
          >)
        : actual.loadRestingHrSeries(...args),
  };
});

/** Touches the rightmost (most recent) point of the named chart and returns its readout. */
function touchLast(name: string): HTMLElement {
  const box = screen.getByRole('img', { name });
  box.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
  fireEvent.touchStart(box, { touches: [{ clientX: 300, clientY: 10 }] });
  return within(box.parentElement as HTMLElement).getByTestId('trend-readout');
}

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
  failVo2.on = false;
  failRhr.on = false;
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
    const readout = touchLast('HRV, last 30 days');
    expect(readout).toHaveTextContent(localDay(new Date()));
    expect(readout).toHaveTextContent('50 ms');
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

  it('shows no activities section or sample activity rows', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole('heading', { name: 'Activities' })).not.toBeInTheDocument();
    for (const text of ['Easy run', 'Pool swim', 'Tempo intervals', 'Ride']) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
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

  it('shows the empty text for VO2max and resting HR when no readings exist', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('No VO₂max readings in this range yet')).toBeInTheDocument();
    expect(screen.getByText('No resting HR readings in this range yet')).toBeInTheDocument();
  });

  it('shows the error text for VO2max and resting HR and keeps the other cards', async () => {
    failVo2.on = true;
    failRhr.on = true;
    await seed(db(), 30);
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('VO₂max not available right now')).toBeInTheDocument();
    expect(screen.getByText('Resting HR not available right now')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'HRV, last 30 days' })).toBeInTheDocument();
    expect(screen.getByText('Training load')).toBeInTheDocument();
  });

  it('shows the not-enough-history text and no load chart under 14 days of history', async () => {
    const today = localDay(new Date());
    await activityRepo(db()).upsert('new', {
      date: today,
      startTime: `${today}T07:00:00`,
      trainingLoad: 60,
    });
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('Not enough training history yet')).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: 'Training load, last 30 days' })
    ).not.toBeInTheDocument();
  });

  it('notes that the load chart shows 90 days on 90D', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '90D' }) }));
    expect(screen.getByText(/Training load shows the last 90 days/)).toBeInTheDocument();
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
    const seededLoads: { date: string; load: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const date = addDays(today, -i);
      await dailyMetricRepo(db()).upsert(date, { restingHr: 52 + (i % 3) });
      await activityRepo(db()).upsert(`a${i}`, { date, trainingLoad: 60 + i });
      seededLoads.push({ date, load: 60 + i });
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
    expect(screen.getByText('cycling · running')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Acute 7 d ÷ chronic 28 d; shaded 0.8–1.3 is a reference range, not a baseline.'
      )
    ).toBeInTheDocument();

    const vo2 = touchLast('VO2max, last 30 days');
    expect(vo2).toHaveTextContent(today);
    expect(vo2).toHaveTextContent('running 52.0');
    expect(touchLast('Resting HR, last 30 days')).toHaveTextContent('52 bpm');

    const ratio = trainingLoad(seededLoads, today).ratio;
    expect(ratio).not.toBeNull();
    expect(touchLast('Training load, last 30 days')).toHaveTextContent(
      (ratio as number).toFixed(2)
    );
  });
});
