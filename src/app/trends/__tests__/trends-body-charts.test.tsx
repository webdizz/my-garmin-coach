/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { vo2maxReading } from '@/db/schema';
import { activityRepo } from '@/db/repos/activity';
import { dailyMetricRepo } from '@/db/repos/daily-metrics';
import { addDays, localDay } from '@/trends/window';
import { metadata } from '../page';
import { TrendsBody } from '../trends-body';

// Records the props each chart receives, so colours, names, bands and units are asserted directly.
const mockChartCalls: Record<string, unknown>[] = [];
const mockDb: { db?: Db } = {};
const mockFail = { hrv: false, vo2: false, load: false, rhr: false };

jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(mockDb.db) }));
jest.mock('@/components/trend-chart', () => ({
  TrendChart: (props: Record<string, unknown>) => {
    mockChartCalls.push(props);
    return null;
  },
}));
jest.mock('@/trends/load-hrv', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-hrv')>('@/trends/load-hrv');
  return {
    ...actual,
    loadHrvSeries: (...args: Parameters<typeof actual.loadHrvSeries>) =>
      mockFail.hrv
        ? Promise.resolve({ status: 'error' } as unknown as Awaited<
            ReturnType<typeof actual.loadHrvSeries>
          >)
        : actual.loadHrvSeries(...args),
  };
});
jest.mock('@/trends/load-vo2max', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-vo2max')>('@/trends/load-vo2max');
  return {
    ...actual,
    loadVo2maxSeries: (...args: Parameters<typeof actual.loadVo2maxSeries>) =>
      mockFail.vo2
        ? Promise.resolve({ status: 'error' } as unknown as Awaited<
            ReturnType<typeof actual.loadVo2maxSeries>
          >)
        : actual.loadVo2maxSeries(...args),
  };
});
jest.mock('@/trends/load-training-load', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-training-load')>(
    '@/trends/load-training-load'
  );
  return {
    ...actual,
    loadTrainingLoadSeries: (...args: Parameters<typeof actual.loadTrainingLoadSeries>) =>
      mockFail.load
        ? Promise.resolve({ status: 'error' } as unknown as Awaited<
            ReturnType<typeof actual.loadTrainingLoadSeries>
          >)
        : actual.loadTrainingLoadSeries(...args),
  };
});
jest.mock('@/trends/load-resting-hr', () => {
  const actual = jest.requireActual<typeof import('@/trends/load-resting-hr')>(
    '@/trends/load-resting-hr'
  );
  return {
    ...actual,
    loadRestingHrSeries: (...args: Parameters<typeof actual.loadRestingHrSeries>) =>
      mockFail.rhr
        ? Promise.resolve({ status: 'error' } as unknown as Awaited<
            ReturnType<typeof actual.loadRestingHrSeries>
          >)
        : actual.loadRestingHrSeries(...args),
  };
});

const PALETTE = ['#c4f24a', '#7cb8ff', '#fbbf24', '#fb7185'];

/** The props of the most recent chart drawn with the given accessible name. */
function chartProps(ariaLabel: string): Record<string, unknown> | undefined {
  return [...mockChartCalls].reverse().find((p) => p.ariaLabel === ariaLabel);
}

async function renderBody(range?: string) {
  mockChartCalls.length = 0;
  const { container } = render(
    await TrendsBody({
      searchParams: Promise.resolve(range === undefined ? {} : { range }),
    })
  );
  return container;
}

async function seedHrv(count: number) {
  const today = localDay(new Date());
  for (let i = 0; i < count; i++) {
    await dailyMetricRepo(mockDb.db as Db).upsert(addDays(today, -i), {
      hrvLastNight: 50 + (i % 5),
    });
  }
}

async function seedRestingHr(count: number) {
  const today = localDay(new Date());
  for (let i = 0; i < count; i++) {
    await dailyMetricRepo(mockDb.db as Db).upsert(addDays(today, -i), {
      restingHr: 52 + (i % 3),
    });
  }
}

describe('Trends body charts and card states', () => {
  beforeEach(async () => {
    mockDb.db = await createTestDb();
    mockFail.hrv = false;
    mockFail.vo2 = false;
    mockFail.load = false;
    mockFail.rhr = false;
  });

  it('titles the Trends page, with its browser title from metadata', () => {
    expect(metadata.title).toBe('Trends · Baseline');
  });

  describe('HRV', () => {
    it('draws the HRV series in its colour, unit and 0-decimal format, with the band', async () => {
      await seedHrv(30);
      await renderBody();
      const props = chartProps('HRV, last 30 days');
      expect(props).toBeDefined();
      const [only] = props?.series as { name: string; color: string }[];
      expect(props?.series).toHaveLength(1);
      expect({ name: only.name, color: only.color }).toEqual({ name: 'HRV', color: '#4cc3a1' });
      expect(props?.format).toEqual({ unit: 'ms', decimals: 0 });
      const band = props?.band as { low: number; high: number } | null | undefined;
      expect(band).toBeTruthy();
      expect(band?.low).toBeLessThanOrEqual(band?.high ?? Number.NEGATIVE_INFINITY);
    });

    it('shows the latest value with its date, rounded to whole milliseconds', async () => {
      await seedHrv(30);
      await renderBody();
      const today = localDay(new Date());
      expect(screen.getByText(`Latest 50 ms · ${today}`)).toBeInTheDocument();
    });

    it('draws no chart and no coverage line when the HRV read fails, only the error text', async () => {
      mockFail.hrv = true;
      await renderBody();
      expect(screen.getByText('HRV not available right now')).toBeInTheDocument();
      expect(chartProps('HRV, last 30 days')).toBeUndefined();
      expect(screen.queryByText('No HRV readings in this range yet')).toBeNull();
      expect(screen.queryByText(/days with readings/)).toBeNull();
      expect(screen.queryByText(/Latest /)).toBeNull();
    });

    it('states the empty HRV range with no chart, when there are no readings', async () => {
      await renderBody();
      expect(screen.getByText('No HRV readings in this range yet')).toBeInTheDocument();
      expect(chartProps('HRV, last 30 days')).toBeUndefined();
      expect(screen.queryByText('HRV not available right now')).toBeNull();
    });
  });

  describe('VO2max', () => {
    async function seedSports() {
      const today = localDay(new Date());
      // vo2max_reading is unique per date, so each sport gets its own day inside the window.
      const sports = ['running', 'cycling', 'swimming', 'hiking', 'rowing'];
      await db()
        .insert(vo2maxReading)
        .values([
          ...sports.map((sport, i) => ({ date: addDays(today, -i), vo2Max: 52 - i, sport })),
          // A sport whose only in-range reading has no value is left out of the chart.
          { date: addDays(today, -10), vo2Max: null, sport: 'walking' },
          // Only outside the 30-day window, so it has no value in range and is left out.
          { date: addDays(today, -400), vo2Max: 30, sport: 'paddling' },
        ]);
    }
    const db = (): Db => {
      if (!mockDb.db) throw new Error('test db not ready');
      return mockDb.db;
    };

    it('draws one series per sport in range, colours cycling through the palette, with the decimal format', async () => {
      await seedSports();
      await renderBody();
      const props = chartProps('VO2max, last 30 days');
      expect(props).toBeDefined();
      const series = props?.series as { name: string; color: string }[];
      expect(series.map((s) => s.name).sort()).toEqual([
        'cycling',
        'hiking',
        'rowing',
        'running',
        'swimming',
      ]);
      series.forEach((s, i) => {
        expect(s.color).toBe(PALETTE[i % PALETTE.length]);
      });
      expect(series.at(4)?.color).toBe(PALETTE[0]);
      expect(series.some((s) => s.name === 'walking')).toBe(false);
      expect(props?.format).toEqual({ decimals: 1 });
      expect(screen.queryByText('No VO₂max readings in this range yet')).toBeNull();
    });

    it('lists the sports drawn, joined with a middle dot', async () => {
      await seedSports();
      await renderBody();
      const props = chartProps('VO2max, last 30 days') as { series: { name: string }[] };
      expect(screen.getByText(props.series.map((s) => s.name).join(' · '))).toBeInTheDocument();
      expect(screen.queryByText(/paddling/)).toBeNull();
      expect(screen.queryByText(/walking/)).toBeNull();
    });

    it('draws no VO2max chart and says so when there are no readings', async () => {
      await renderBody();
      expect(screen.getByText('No VO₂max readings in this range yet')).toBeInTheDocument();
      expect(chartProps('VO2max, last 30 days')).toBeUndefined();
      expect(screen.queryByText('VO₂max not available right now')).toBeNull();
    });

    it('shows the error text, and no empty-range text, when the read fails', async () => {
      mockFail.vo2 = true;
      await renderBody();
      expect(screen.getByText('VO₂max not available right now')).toBeInTheDocument();
      expect(screen.queryByText('No VO₂max readings in this range yet')).toBeNull();
      expect(chartProps('VO2max, last 30 days')).toBeUndefined();
    });
  });

  describe('training load', () => {
    it('draws the load ratio in its colour and reference zone with the two-decimal format', async () => {
      const today = localDay(new Date());
      for (let i = 0; i < 30; i++) {
        await activityRepo(db()).upsert(`a${i}`, {
          date: addDays(today, -i),
          trainingLoad: 60 + i,
        });
      }
      await renderBody();
      const props = chartProps('Training load, last 30 days');
      expect(props).toBeDefined();
      const [only] = props?.series as { name: string; color: string }[];
      expect(props?.series).toHaveLength(1);
      expect({ name: only.name, color: only.color }).toEqual({
        name: 'Load ratio',
        color: '#c4f24a',
      });
      expect(props?.referenceZone).toEqual([0.8, 1.3]);
      expect(props?.format).toEqual({ decimals: 2 });
      expect(screen.getByText(/Acute 7 d ÷ chronic 28 d; shaded 0.8–1.3/)).toBeInTheDocument();
    });

    it('shows the error text only, with no chart or history text, when the read fails', async () => {
      mockFail.load = true;
      await renderBody();
      expect(screen.getByText('Training load not available right now')).toBeInTheDocument();
      expect(screen.queryByText('Not enough training history yet')).toBeNull();
      expect(chartProps('Training load, last 30 days')).toBeUndefined();
      expect(screen.queryByText(/Acute 7 d/)).toBeNull();
      expect(screen.queryByText(/Training load shows the last/)).toBeNull();
    });

    function db(): Db {
      if (!mockDb.db) throw new Error('test db not ready');
      return mockDb.db;
    }
  });

  describe('resting HR', () => {
    it('draws resting HR in its colour, with the bpm format and a band for each day that has one', async () => {
      await seedRestingHr(30);
      await renderBody();
      const props = chartProps('Resting HR, last 30 days');
      expect(props).toBeDefined();
      const [only] = props?.series as { name: string; color: string }[];
      expect(props?.series).toHaveLength(1);
      expect({ name: only.name, color: only.color }).toEqual({
        name: 'Resting HR',
        color: '#fbbf24',
      });
      expect(props?.format).toEqual({ unit: 'bpm', decimals: 0 });
      const band = props?.band as { date: string; low: number; high: number }[];
      expect(Array.isArray(band)).toBe(true);
      expect(band.length).toBeGreaterThan(0);
      band.forEach((b) => {
        expect(Object.keys(b).sort()).toEqual(['date', 'high', 'low']);
      });
      expect(screen.getByText('30 of 30 days with resting HR readings')).toBeInTheDocument();
      expect(screen.queryByText('No resting HR readings in this range yet')).toBeNull();
    });

    it('states the empty resting HR range with no chart, when there are no readings', async () => {
      await renderBody();
      expect(screen.getByText('No resting HR readings in this range yet')).toBeInTheDocument();
      expect(chartProps('Resting HR, last 30 days')).toBeUndefined();
      expect(screen.getByText('0 of 30 days with resting HR readings')).toBeInTheDocument();
    });

    it('shows the error text only, with no coverage line, when the read fails', async () => {
      mockFail.rhr = true;
      await renderBody();
      expect(screen.getByText('Resting HR not available right now')).toBeInTheDocument();
      expect(chartProps('Resting HR, last 30 days')).toBeUndefined();
      expect(screen.queryByText(/days with resting HR readings/)).toBeNull();
      expect(screen.queryByText('No resting HR readings in this range yet')).toBeNull();
    });
  });
});
