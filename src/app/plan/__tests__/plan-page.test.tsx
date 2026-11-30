/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { planRepo } from '@/db/repos/plan';
import { youProfileRepo } from '@/db/repos/you-profile';
import { PlanBody } from '../plan-body';

const dbRef: { db?: Db } = {};
function requireDb(): Db {
  if (!dbRef.db) throw new Error('test DB not initialised');
  return dbRef.db;
}
jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

// Synthetic data only. The week of 4 March 2030 is fixed so the test does not depend on today.
const WEEK = '2030-03-04';

/** Renders the async body directly; the page itself only wraps it in Suspense. */
async function renderPlan(query: Record<string, string> = {}) {
  const body = await PlanBody({ searchParams: Promise.resolve(query) });
  return render(<main>{body}</main>);
}

describe('Plan page', () => {
  beforeEach(async () => {
    dbRef.db = await createTestDb();
  });

  it('renders the week range from the query and the week strip', async () => {
    await renderPlan({ week: WEEK, day: '2030-03-05' });
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByText('4 – 10 Mar 2030')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Week' })).toBeInTheDocument();
  });

  it('shows empty states for a week with no sessions', async () => {
    await renderPlan({ week: WEEK, day: '2030-03-05' });
    expect(screen.getByText('No sessions planned for this day.')).toBeInTheDocument();
    expect(screen.getByText('No goal set')).toBeInTheDocument();
    expect(screen.getByText('No intensity set yet.')).toBeInTheDocument();
  });

  it('lists the selected day sessions with minutes and an edit control', async () => {
    const repo = planRepo(requireDb());
    await repo.addSlot({
      weekStart: WEEK,
      date: '2030-03-05',
      sport: 'running',
      sessionType: 'Easy run',
      durationS: 2700,
      intensity: 'easy',
    });
    await renderPlan({ week: WEEK, day: '2030-03-05' });
    expect(screen.getByText('Easy run')).toBeInTheDocument();
    expect(screen.getByText('running · 45 min · Easy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Easy run' })).toBeInTheDocument();
  });

  it('shows the goal in the header and the week load in minutes', async () => {
    await youProfileRepo(requireDb()).setGoal({
      event: 'Half marathon',
      date: '2030-10-12',
      target: null,
    });
    await planRepo(requireDb()).addSlot({
      weekStart: WEEK,
      date: '2030-03-05',
      sport: 'running',
      durationS: 3600,
      intensity: 'hard',
    });
    await renderPlan({ week: WEEK });
    expect(screen.getByText('Half marathon')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Planned minutes per day this week' })
    ).toBeInTheDocument();
    expect(screen.getByText('60 min')).toBeInTheDocument();
  });

  it('shows pending suggestions read-only, with no Apply or Keep buttons', async () => {
    const repo = planRepo(requireDb());
    const slot = await repo.addSlot({ weekStart: WEEK, date: '2030-03-09', sport: 'running' });
    await repo.propose({
      slotId: slot.id,
      proposedChange: { intensity: 'easy' },
      reason: 'Rain on the long run',
      metricsUsed: [],
    });
    await renderPlan({ week: WEEK });
    expect(screen.getByText('Rain on the long run')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep' })).toBeNull();
  });

  it('shows the add form for a day in a week reached by the arrows', async () => {
    // The arrows link to ?week=X with no day. The selected day must move into that week.
    await renderPlan({ week: '2030-03-11' });
    expect(screen.getByRole('form', { name: 'Add session' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Mon/ })).toHaveAttribute('aria-current', 'date');
  });

  it('falls back to the Monday when today is not in the requested week', async () => {
    await renderPlan({ week: '2030-03-11', day: '2030-03-05' });
    const monday = screen.getByRole('link', { name: /^Mon/ });
    expect(monday).toHaveAttribute('aria-current', 'date');
    expect(monday).toHaveAttribute('href', expect.stringContaining('day=2030-03-11'));
  });

  it('falls back to the current week for an invalid week parameter', async () => {
    await renderPlan({ week: 'not-a-date' });
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
  });

  it('leaves no mock or sample text on the screen', async () => {
    await renderPlan({ week: WEEK });
    expect(screen.queryByText(/Sample data/i)).toBeNull();
    expect(screen.queryByText('HALF MARATHON 12 OCT')).toBeNull();
    expect(screen.queryByText('WEATHER RISK')).toBeNull();
  });
});
