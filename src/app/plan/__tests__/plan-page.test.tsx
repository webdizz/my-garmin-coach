/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { activityRepo } from '@/db/repos/activity';
import { planRepo } from '@/db/repos/plan';
import type { TodayOptionsState } from '@/plan/recommend/state';
import { PlanBody } from '../plan-body';
import { isPickOptionId } from '@/plan/pick-id';

const dbRef: { db?: Db } = {};
jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

// Fixed today options so the card content is deterministic. Real rules are covered in plan/recommend.
const todayState: TodayOptionsState = {
  asOf: '2030-03-05',
  ceiling: {
    max: 'easy',
    maxDurationS: 2700,
    causes: ['readiness take it easy'],
    reasons: [
      { metric: 'readiness', from: '2030-03-05', to: '2030-03-05', value: 42, unit: 'score', n: 7 },
    ],
    alert: false,
  },
  note: 'Informational only.',
  options: [
    {
      id: 'run-long-easy',
      source: 'library',
      family: 'run',
      label: 'Long easy run · 45 min',
      intensity: 'easy',
      durationS: 2700,
      reason: 'Done 6 times in the last year.',
      evidence: [
        {
          metric: 'library_sessions',
          from: '2030-03-01',
          to: '2030-03-01',
          value: 6,
          unit: 'sessions',
          n: 6,
        },
      ],
    },
    {
      id: 'mobility-yoga',
      source: 'explore',
      family: 'mobility',
      label: 'Easy yoga · 30 min',
      intensity: 'easy',
      durationS: 1800,
      reason: 'Low load, good on a tired day.',
      evidence: [],
    },
    {
      id: 'rest',
      source: 'rest',
      family: 'rest',
      label: 'Rest',
      intensity: 'rest',
      durationS: null,
      reason: 'Rest is always an option.',
      evidence: [],
    },
  ],
};
jest.mock('@/plan/recommend/state', () => ({
  getTodayOptions: jest.fn(async () => todayState),
}));

// Synthetic data only. Week of 4 March 2030, "today" is Tue 5 March 2030 at noon local time.
const WEEK = '2030-03-04';
const MON = '2030-03-04';
const TUE = '2030-03-05';
const NOON = new Date(2030, 2, 5, 12, 0);

/** Renders the async body directly; the page itself only wraps it in Suspense. */
async function renderPlan(query: Record<string, string> = {}) {
  const body = await PlanBody({ searchParams: Promise.resolve(query) });
  return render(<main>{body}</main>);
}

describe('Plan page', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: NOON, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    dbRef.db = await createTestDb();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the week range, the week strip and the header', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByText('4 – 10 Mar 2030')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Week' })).toBeInTheDocument();
  });

  it('shows the today card with the limit, the note and the options', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    expect(screen.getByText('Limit: easy. readiness take it easy.')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Informational only.');
    expect(screen.getByText('Long easy run · 45 min')).toBeInTheDocument();
    expect(screen.getAllByText('Rest').length).toBeGreaterThan(0);
  });

  it('tags the explore option NEW and offers Pick on every option', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    const yoga = screen.getByText('Easy yoga · 30 min').closest('div') as HTMLElement;
    expect(within(yoga).getByText('NEW')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick Long easy run · 45 min' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick Rest' })).toBeInTheDocument();
  });

  it('collapses the evidence under "Numbers used"', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    const details = screen.getAllByText('Numbers used');
    expect(details.length).toBeGreaterThan(0);
    expect(details[0].closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText(/library sessions 6 sessions/)).toBeInTheDocument();
  });

  it('has no add, edit or delete session controls', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    expect(screen.queryByRole('button', { name: /add|edit|delete/i })).toBeNull();
    expect(screen.queryByText(/add session/i)).toBeNull();
  });

  it('shows PICKED with Undo for today’s open pick', async () => {
    await planRepo(dbRef.db as Db).pickToday(
      {
        date: TUE,
        sport: 'run',
        sessionType: 'run-long-easy',
        durationS: 2700,
        intensity: 'easy',
      },
      isPickOptionId
    );
    await renderPlan({ week: WEEK, day: TUE });
    const card = screen.getByText('Long easy run · 45 min').closest('div') as HTMLElement;
    expect(within(card).getByText('PICKED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pick Long easy run · 45 min' })).toBeNull();
  });

  it('shows a past day’s real activity with no pick', async () => {
    await activityRepo(dbRef.db as Db).upsert('mon-run', {
      date: MON,
      typeKey: 'running',
      durationS: 2700,
    });
    await renderPlan({ week: WEEK, day: MON });
    expect(screen.getByText('run')).toBeInTheDocument();
    expect(screen.getAllByText('45 min').length).toBeGreaterThan(0);
  });

  it('says no activities were recorded for a past day with a pick but no activity', async () => {
    await planRepo(dbRef.db as Db).addSlot({ weekStart: WEEK, date: MON, sport: 'run' });
    await renderPlan({ week: WEEK, day: MON });
    expect(screen.getByText('No activities recorded.')).toBeInTheDocument();
  });

  it('shows the real activity on today even when the open pick is a different sport', async () => {
    await planRepo(dbRef.db as Db).pickToday(
      {
        date: TUE,
        sport: 'ride',
        sessionType: 'ride-vo2',
        durationS: 3600,
      },
      isPickOptionId
    );
    await activityRepo(dbRef.db as Db).upsert('tue-run', {
      date: TUE,
      typeKey: 'running',
      durationS: 1800,
    });
    await renderPlan({ week: WEEK, day: TUE });
    expect(screen.getByText('Open pick: ride · 60 min')).toBeInTheDocument();
    expect(screen.getByText('run')).toBeInTheDocument();
    expect(screen.getAllByText('30 min').length).toBeGreaterThan(0);
  });

  it('says nothing yet for a future day', async () => {
    await renderPlan({ week: WEEK, day: '2030-03-09' });
    expect(screen.getByText('Nothing yet.')).toBeInTheDocument();
  });

  it('puts the weekday and date above a fixed-height bar area on every day', async () => {
    await renderPlan({ week: WEEK, day: TUE });
    const nav = screen.getByRole('navigation', { name: 'Week' });
    const dayCells = within(nav).getAllByTestId('day-cell');
    expect(dayCells).toHaveLength(7);
    for (const cell of dayCells) {
      const labelBlock = within(cell).getByTestId('day-label');
      const barArea = within(cell).getByTestId('day-bar-area');
      // Label and date come first, then the bar area, whatever the bar height is.
      expect(
        labelBlock.compareDocumentPosition(barArea) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(barArea.style.height).toBe('56px');
    }
  });

  it('falls back to today, then Monday, when the requested day is outside the week', async () => {
    await renderPlan({ week: WEEK, day: '2030-04-01' });
    expect(screen.getByRole('heading', { name: '2030-03-05' })).toBeInTheDocument();
  });
});
