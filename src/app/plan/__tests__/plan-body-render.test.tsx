/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react';
import type { PlanState } from '@/plan/state';
import type { TodayOptionsState } from '@/plan/recommend/state';
import { getPlanState } from '@/plan/state';
import { getTodayOptions } from '@/plan/recommend/state';
import { PlanBody } from '../plan-body';

// Synthetic fixtures only. Week of Mon 4 March 2030; "today" is Tue 5 March 2030 at noon.
jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(undefined) }));
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('@/plan/state', () => ({ getPlanState: jest.fn() }));
jest.mock('@/plan/recommend/state', () => ({ getTodayOptions: jest.fn() }));

const NOON = new Date(2030, 2, 5, 12, 0);
const DATES = ['2030-03-04', '2030-03-05', '2030-03-06', '2030-03-07', '2030-03-08'].concat([
  '2030-03-09',
  '2030-03-10',
]);

function planFixture(over: Partial<PlanState> = {}): PlanState {
  return {
    weekStart: '2030-03-04',
    weekRange: '4 – 10 Mar 2030',
    prevWeek: '2030-02-25',
    nextWeek: '2030-03-11',
    selectedDay: '2030-03-05',
    today: '2030-03-05',
    days: DATES.map((date) => ({ date, activities: [] })),
    dayMinutes: [0, 0, 0, 0, 0, 0, 0],
    dayEasyPercent: [null, null, null, null, null, null, null],
    totalMinutes: 0,
    easyPercent: null,
    todayPick: null,
    goal: null,
    pendingSuggestions: [],
    weatherLimits: undefined,
    ...over,
  } as unknown as PlanState;
}

const todayFixture: TodayOptionsState = {
  asOf: '2030-03-05',
  ceiling: {
    max: 'easy',
    maxDurationS: 2700,
    causes: ['readiness take it easy'],
    reasons: [],
    alert: false,
    impactFlush: false,
  },
  note: null,
  options: [
    {
      id: 'run-long-easy',
      source: 'library',
      family: 'run',
      label: 'Long easy run',
      intensity: 'easy',
      durationS: 2700,
      reason: 'Done 6 times in the last year.',
      evidence: [],
    },
  ],
} as unknown as TodayOptionsState;

const mockedPlan = getPlanState as jest.MockedFunction<typeof getPlanState>;
const mockedToday = getTodayOptions as jest.MockedFunction<typeof getTodayOptions>;

async function renderPlan(query: Record<string, string | string[]> = {}) {
  const body = await PlanBody({
    searchParams: Promise.resolve(query as Record<string, string>),
  });
  return render(<main>{body}</main>);
}

describe('Plan body rendering', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOON, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    mockedPlan.mockReset();
    mockedPlan.mockResolvedValue(planFixture());
    mockedToday.mockReset();
    mockedToday.mockResolvedValue(todayFixture);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('week and day selection passed to getPlanState', () => {
    it('defaults to the Monday of today’s week and today', async () => {
      await renderPlan();
      expect(mockedPlan.mock.calls[0][1]).toEqual({
        weekStart: '2030-03-04',
        selectedDay: '2030-03-05',
        now: NOON,
      });
    });

    it('snaps a requested week to its Monday', async () => {
      await renderPlan({ week: '2030-03-12' });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({
        weekStart: '2030-03-11',
        selectedDay: '2030-03-11',
      });
    });

    it('keeps a requested day that is inside the requested week', async () => {
      await renderPlan({ week: '2030-03-04', day: '2030-03-07' });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({ selectedDay: '2030-03-07' });
    });

    it('uses today when the requested day is outside the week but today is inside it', async () => {
      await renderPlan({ week: '2030-03-04', day: '2030-03-12' });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({ selectedDay: '2030-03-05' });
    });

    it('uses the Monday when neither the requested day nor today is in the week', async () => {
      await renderPlan({ week: '2030-03-11', day: '2030-04-01' });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({
        weekStart: '2030-03-11',
        selectedDay: '2030-03-11',
      });
    });

    it('falls back to the default week when the requested week is not a date', async () => {
      await renderPlan({ week: 'soon' });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({ weekStart: '2030-03-04' });
    });

    it('reads only the first value when a parameter is repeated', async () => {
      await renderPlan({ week: ['2030-03-11', '2030-03-18'] });
      expect(mockedPlan.mock.calls[0][1]).toMatchObject({ weekStart: '2030-03-11' });
    });
  });

  describe('week overview', () => {
    it('links the previous and next week arrows', async () => {
      await renderPlan();
      expect(screen.getByRole('link', { name: 'Previous week' })).toHaveAttribute(
        'href',
        '/plan?week=2030-02-25'
      );
      expect(screen.getByRole('link', { name: 'Next week' })).toHaveAttribute(
        'href',
        '/plan?week=2030-03-11'
      );
      expect(screen.getByText('4 – 10 Mar 2030')).toBeInTheDocument();
    });

    it('marks only the selected day as the current date and links each day to itself', async () => {
      await renderPlan({ day: '2030-03-05' });
      const selected = screen.getByRole('link', { name: /Tue/ });
      expect(selected).toHaveAttribute('aria-current', 'date');
      expect(selected).toHaveAttribute('href', '/plan?week=2030-03-04&day=2030-03-05');
      expect(screen.getByRole('link', { name: /Mon/ })).not.toHaveAttribute('aria-current');
    });

    it('labels the day cells Mon to Sun with the day of the month', async () => {
      await renderPlan();
      const mon = screen.getByRole('link', { name: /Mon/ });
      expect(within(mon).getByText('4')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Sun/ })).toBeInTheDocument();
    });

    it('describes each day for screen readers, with activity count, minutes and hard share', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          days: DATES.map((date, i) => ({
            date,
            activities:
              i === 0
                ? [
                    {
                      id: 'a1',
                      typeKey: 'running',
                      family: 'run',
                      minutes: 60,
                      distanceKm: null,
                      intensity: 'easy',
                      matchedPick: false,
                    },
                    {
                      id: 'a2',
                      typeKey: 'cycling',
                      family: 'ride',
                      minutes: 30,
                      distanceKm: null,
                      intensity: 'hard',
                      matchedPick: false,
                    },
                  ]
                : [],
          })),
          dayMinutes: [90, 0, 0, 0, 0, 0, 0],
          dayEasyPercent: [80, null, null, null, null, null, null],
        })
      );
      await renderPlan();
      expect(screen.getByRole('link', { name: /Mon/ }).querySelector('.sr-only')).toHaveTextContent(
        '2 activities, 90 min recorded, 20% hard'
      );
      expect(screen.getByRole('link', { name: /Tue/ }).querySelector('.sr-only')).toHaveTextContent(
        /^no activities$/
      );
    });

    it('omits the hard share in the day description when no minutes have an intensity', async () => {
      await renderPlan();
      const tue = screen.getByRole('link', { name: /Tue/ }).querySelector('.sr-only');
      expect(tue?.textContent).toBe('no activities');
    });

    it('sizes the day bars to the busiest day, with a 2px stub for an empty day', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          dayMinutes: [60, 30, 3, 0, 0, 0, 0],
          dayEasyPercent: [null, null, null, null, null, null, null],
        })
      );
      const { container } = await renderPlan();
      const bars = Array.from<HTMLElement>(container.querySelectorAll('nav i'));
      expect(bars[0].style.height).toBe('56px');
      expect(bars[1].style.height).toBe('28px');
      expect(bars[2].style.height).toBe('6px');
      expect(bars[3].style.height).toBe('2px');
    });

    it('shows the easy and hard split with the 80/20 target for the goal', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          easyPercent: 75,
          totalMinutes: 135,
          goal: { event: 'Half marathon', date: '2030-10-12' },
        })
      );
      await renderPlan();
      expect(screen.getByText('Done')).toBeInTheDocument();
      expect(screen.getByText('135 min')).toBeInTheDocument();
      expect(
        screen.getByText('Easy 75% · hard 25%. Target 80/20 for Half marathon.')
      ).toBeInTheDocument();
      expect(screen.getByText('Half marathon')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Moderate counts as easy. Only hard activities count toward the hard share.'
        )
      ).toBeInTheDocument();
    });

    it('says no intensity is recorded and hides the moderate note when there is no split', async () => {
      await renderPlan();
      expect(screen.getByText('No intensity recorded yet.')).toBeInTheDocument();
      expect(screen.getByText('No goal set')).toBeInTheDocument();
      expect(screen.queryByText(/Moderate counts as easy/)).toBeNull();
    });
  });

  describe('selected day and activities', () => {
    const tueWithRuns = () =>
      planFixture({
        days: DATES.map((date) => ({ date, activities: [] })).map((d) =>
          d.date === '2030-03-05'
            ? {
                ...d,
                activities: [
                  {
                    id: 'r1',
                    typeKey: 'running',
                    family: 'run',
                    minutes: 45,
                    distanceKm: 7.5,
                    intensity: 'moderate',
                    matchedPick: true,
                  },
                  {
                    id: 'r2',
                    typeKey: 'cycling',
                    family: null,
                    minutes: null,
                    distanceKm: null,
                    intensity: null,
                    matchedPick: false,
                  },
                  {
                    id: 'r3',
                    typeKey: null,
                    family: null,
                    minutes: 20,
                    distanceKm: null,
                    intensity: 'hard',
                    matchedPick: false,
                  },
                ],
              }
            : d
        ),
      });

    it('titles the selected day by its date and lists each activity', async () => {
      mockedPlan.mockResolvedValue(tueWithRuns());
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByRole('heading', { name: '2030-03-05' })).toBeInTheDocument();
      expect(screen.getByText('run')).toBeInTheDocument();
      expect(screen.getByText('45 min · 7.5 km · Moderate')).toBeInTheDocument();
    });

    it('falls back from family to type key to "Activity" for the title, and shows missing durations', async () => {
      mockedPlan.mockResolvedValue(tueWithRuns());
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByText('cycling')).toBeInTheDocument();
      expect(screen.getByText('No duration')).toBeInTheDocument();
      expect(screen.getByText('Activity')).toBeInTheDocument();
      expect(screen.getByText('20 min · Hard')).toBeInTheDocument();
    });

    it('tags a matched pick on its activity', async () => {
      mockedPlan.mockResolvedValue(tueWithRuns());
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByText('MATCHED PICK')).toBeInTheDocument();
    });

    it('says nothing is recorded for a past or current day, and nothing yet for a future one', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({ selectedDay: '2030-03-04', days: [{ date: '2030-03-04', activities: [] }] })
      );
      await renderPlan({ day: '2030-03-04' });
      expect(screen.getByText('No activities recorded.')).toBeInTheDocument();

      mockedPlan.mockResolvedValue(
        planFixture({ selectedDay: '2030-03-06', days: [{ date: '2030-03-06', activities: [] }] })
      );
      await renderPlan({ day: '2030-03-06' });
      expect(screen.getByText('Nothing yet.')).toBeInTheDocument();
    });

    it('renders no section when the selected day is not in the week data', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({ selectedDay: '2030-09-01', days: [{ date: '2030-03-04', activities: [] }] })
      );
      await renderPlan({ day: '2030-03-04' });
      expect(screen.queryByRole('heading', { name: '2030-09-01' })).toBeNull();
      expect(screen.queryByText('No activities recorded.')).toBeNull();
    });

    it('shows today’s open pick on the day with its duration', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'run-long-easy',
            slotId: 's1',
            status: 'planned',
            family: 'run',
            minutes: 45,
          },
        })
      );
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByText('Open pick: run · 45 min')).toBeInTheDocument();
    });

    it('shows an open pick without minutes, and marks a matched pick as matched', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'run-long-easy',
            slotId: 's1',
            status: 'done',
            family: 'run',
            minutes: null,
          },
        })
      );
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByText('Open pick: run · matched')).toBeInTheDocument();
    });

    it('does not show today’s pick on another day', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          selectedDay: '2030-03-06',
          todayPick: {
            id: 'run-long-easy',
            slotId: 's1',
            status: 'planned',
            family: 'run',
            minutes: 45,
          },
        })
      );
      await renderPlan({ day: '2030-03-06' });
      expect(screen.queryByText(/Open pick/)).toBeNull();
    });
  });

  describe('pending suggestions', () => {
    it('lists each pending suggestion reason under Suggested changes', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          pendingSuggestions: [{ id: 's1', slotId: 'x', reason: 'Move the long run to Sunday.' }],
        })
      );
      await renderPlan();
      expect(screen.getByRole('heading', { name: 'Suggested changes' })).toBeInTheDocument();
      expect(screen.getByText('Move the long run to Sunday.')).toBeInTheDocument();
    });

    it('omits the section when nothing is pending', async () => {
      await renderPlan();
      expect(screen.queryByRole('heading', { name: 'Suggested changes' })).toBeNull();
    });
  });

  describe('today card', () => {
    it('says there are no limits when no cause applies', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        ceiling: { ...todayFixture.ceiling, causes: [] },
      });
      await renderPlan();
      expect(screen.getByText('Limit: easy. No limits today.')).toBeInTheDocument();
    });

    it('shows the note only when there is one', async () => {
      await renderPlan();
      expect(screen.queryByRole('note')).toBeNull();
      mockedToday.mockResolvedValue({ ...todayFixture, note: 'Informational only.' });
      await renderPlan();
      expect(screen.getByRole('note')).toHaveTextContent('Informational only.');
    });

    it('labels an explore option NEW and not a library option', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [
          ...todayFixture.options,
          {
            id: 'mobility-yoga',
            source: 'explore',
            family: 'mobility',
            label: 'Easy yoga',
            intensity: 'easy',
            durationS: null,
            reason: 'Low load.',
            evidence: [],
          },
        ],
      } as unknown as TodayOptionsState);
      await renderPlan();
      const yoga = screen.getByText('Easy yoga').closest('div') as HTMLElement;
      expect(within(yoga).getByText('NEW')).toBeInTheDocument();
      const run = screen.getByText('Long easy run').closest('div') as HTMLElement;
      expect(within(run).queryByText('NEW')).toBeNull();
    });

    it('shows intensity and minutes for an option with a duration, and intensity alone without one', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [
          ...todayFixture.options,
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
      } as unknown as TodayOptionsState);
      await renderPlan();
      expect(screen.getByText('Easy · 45 min')).toBeInTheDocument();
      expect(screen.getByText('Rest', { selector: 'p.text-\\[12px\\]' })).toBeInTheDocument();
      expect(screen.getByText('Rest is always an option.')).toBeInTheDocument();
    });

    it('rounds an evidence value to one decimal and names the metric without underscores', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [
          {
            ...todayFixture.options[0],
            evidence: [
              {
                metric: 'library_sessions',
                from: '2030-03-01',
                to: '2030-03-01',
                value: 6.26,
                unit: 'sessions',
                n: 6,
              },
            ],
          },
        ],
      });
      await renderPlan();
      expect(screen.getByText('Numbers used')).toBeInTheDocument();
      expect(screen.getByText('library sessions 6.3 sessions')).toBeInTheDocument();
    });

    it('offers Undo for a picked option that is still open, and PICKED on it', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'run-long-easy',
            slotId: 's1',
            status: 'planned',
            family: 'run',
            minutes: 45,
          },
        })
      );
      await renderPlan();
      const card = screen.getByText('Long easy run').closest('div') as HTMLElement;
      expect(within(card).getByText('PICKED')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pick Long easy run' })).toBeNull();
    });

    it('marks a matched pick DONE, explains it, and offers no undo', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'run-long-easy',
            slotId: 's1',
            status: 'done',
            family: 'run',
            minutes: 45,
          },
        })
      );
      await renderPlan();
      const card = screen.getByText('Long easy run').closest('div') as HTMLElement;
      expect(within(card).getByText('DONE')).toBeInTheDocument();
      expect(screen.getByText('Matched to a recorded activity.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Pick Long easy run' })).toBeNull();
    });

    it('still shows a pick whose option is no longer offered, with Undo', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'gone-option',
            slotId: 's1',
            status: 'planned',
            family: 'ride',
            minutes: 30,
          },
        })
      );
      await renderPlan();
      expect(screen.getByText('Your pick: ride · 30 min')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1);
    });

    it('does not repeat a stale pick once it is done, and omits the minutes when unknown', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'gone-option',
            slotId: 's1',
            status: 'done',
            family: 'ride',
            minutes: null,
          },
        })
      );
      await renderPlan();
      expect(screen.queryByText(/Your pick/)).toBeNull();

      mockedPlan.mockResolvedValue(
        planFixture({
          todayPick: {
            id: 'gone-option',
            slotId: 's1',
            status: 'planned',
            family: 'ride',
            minutes: null,
          },
        })
      );
      await renderPlan();
      expect(screen.getByText('Your pick: ride')).toBeInTheDocument();
    });

    it('offers Pick on every option that is not picked', async () => {
      await renderPlan();
      expect(screen.getByRole('button', { name: 'Pick Long easy run' })).toBeInTheDocument();
    });
  });

  describe('details the rendering depends on', () => {
    it('shows no evidence list for an option without evidence', async () => {
      await renderPlan();
      expect(screen.queryByText('Numbers used')).toBeNull();
    });

    it('joins several evidence items with a middle dot', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [
          {
            ...todayFixture.options[0],
            evidence: [
              {
                metric: 'library_sessions',
                from: '2030-03-01',
                to: '2030-03-01',
                value: 6,
                unit: 'sessions',
                n: 6,
              },
              {
                metric: 'readiness',
                from: '2030-03-05',
                to: '2030-03-05',
                value: 42,
                unit: 'score',
                n: 7,
              },
            ],
          },
        ],
      });
      await renderPlan();
      expect(
        screen.getByText('library sessions 6 sessions · readiness 42 score')
      ).toBeInTheDocument();
    });

    it('lists every limiting cause, comma separated', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        ceiling: { ...todayFixture.ceiling, causes: ['readiness take it easy', 'sleep low'] },
      });
      await renderPlan();
      expect(
        screen.getByText('Limit: easy. readiness take it easy, sleep low.')
      ).toBeInTheDocument();
    });

    it('says a pick is matched only when today’s pick is done', async () => {
      await renderPlan();
      expect(screen.queryByText('Matched to a recorded activity.')).toBeNull();
    });

    it('marks the active day with the accent border and the others with the line border', async () => {
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByRole('link', { name: /Tue/ })).toHaveClass(
        'border-[var(--border-accent)]',
        'text-[var(--color-accent)]'
      );
      expect(screen.getByRole('link', { name: /Mon/ })).toHaveClass(
        'border-[var(--color-line)]',
        'text-[var(--color-muted)]'
      );
    });

    it('sizes the bar area to its fixed height', async () => {
      const { container } = await renderPlan();
      const bar = container.querySelector('nav i') as HTMLElement;
      expect((bar.parentElement as HTMLElement).style.height).toBe('56px');
    });

    it('fills an unrated day with the line colour and a rated day with the easy-to-hard gradient', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({
          dayMinutes: [30, 30, 0, 0, 0, 0, 0],
          dayEasyPercent: [80, null, null, null, null, null, null],
        })
      );
      const { container } = await renderPlan();
      const bars = Array.from<HTMLElement>(container.querySelectorAll('nav i'));
      expect(bars[0].style.background).toContain('linear-gradient(to top, var(--color-accent) 80%');
      expect(bars[1].style.background).toContain('var(--color-line)');
    });

    it('treats an unselected day as today when today is the selected day', async () => {
      mockedPlan.mockResolvedValue(
        planFixture({ selectedDay: '2030-03-05', days: [{ date: '2030-03-05', activities: [] }] })
      );
      await renderPlan({ day: '2030-03-05' });
      expect(screen.getByText('No activities recorded.')).toBeInTheDocument();
      expect(screen.queryByText('Nothing yet.')).toBeNull();
    });

    it('asks for today’s options at the same moment as the plan', async () => {
      await renderPlan();
      expect(mockedToday.mock.calls[0][1]).toEqual({ now: NOON });
    });
  });

  describe('session phases on the option card', () => {
    const explorePhases = [
      { part: 'warmup', durationS: 600, detail: 'Easy jog' },
      { part: 'main', durationS: 1200, detail: 'Steady' },
      { part: 'cooldown', durationS: 300, detail: 'Walk' },
    ];

    const exploreOption = (over: Record<string, unknown>) => ({
      id: 'walk-brisk',
      source: 'explore',
      family: 'walk',
      label: 'Zone 2 brisk walk',
      intensity: 'easy',
      durationS: 2100,
      reason: 'Low-impact aerobic time at an easy heart rate.',
      evidence: [
        {
          metric: 'readiness',
          from: '2030-03-05',
          to: '2030-03-05',
          value: 42,
          unit: 'score',
          n: 7,
        },
      ],
      ...over,
    });

    it('lists warm-up, main and cool-down in order on an explore card, visible without a click', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [exploreOption({ phases: explorePhases })],
      } as unknown as TodayOptionsState);
      await renderPlan();
      const list = screen.getByRole('list', { name: 'Session phases' });
      expect(list.closest('details')).toBeNull();
      expect(
        within(list)
          .getAllByRole('listitem')
          .map((li) => li.textContent)
      ).toEqual([
        'Warm-up · 10 min · Easy jog',
        'Main · 20 min · Steady',
        'Cool-down · 5 min · Walk',
      ]);
    });

    it('places the list between the reason and the Numbers used disclosure', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [exploreOption({ phases: explorePhases })],
      } as unknown as TodayOptionsState);
      await renderPlan();
      const reason = screen.getByText('Low-impact aerobic time at an easy heart rate.');
      const list = screen.getByRole('list', { name: 'Session phases' });
      const numbers = screen.getByText('Numbers used');
      expect(reason.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(list.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('renders no phase list for an option without phases', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [exploreOption({})],
      } as unknown as TodayOptionsState);
      await renderPlan();
      expect(screen.queryByRole('list', { name: 'Session phases' })).toBeNull();
    });

    it('renders no phase list for an option with an empty phases array', async () => {
      mockedToday.mockResolvedValue({
        ...todayFixture,
        options: [exploreOption({ phases: [] })],
      } as unknown as TodayOptionsState);
      await renderPlan();
      expect(screen.queryByRole('list', { name: 'Session phases' })).toBeNull();
    });
  });
});
