import Link from 'next/link';
import { connection } from 'next/server';
import { BarChart } from '@/components/mock-charts';
import { Card, ScreenHeader, Section, Tag } from '@/components/mock-ui';
import { getDb } from '@/db';
import { parseDay, mondayOf } from '@/db/repos/day';
import { firstParam } from '@/lib/search-params';
import { DeleteSession, SessionSheet, type SessionValues } from '@/plan/actions';
import { INTENSITY_LABEL } from '@/plan/format';
import { getPlanState, type PlanSession, type PlanState } from '@/plan/state';
import { weekDays } from '@/plan/week';
import { localDay } from '@/you/state';

const DAY_LABEL = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** Parses a URL day or week, falling back to the default when it is absent or invalid. */
function safeDay(raw: string | undefined, fallback: string): string {
  if (raw === undefined) return fallback;
  try {
    return parseDay(raw, 'day');
  } catch {
    return fallback;
  }
}

function minutesLabel(minutes: number | null): string {
  if (minutes === null) return 'No duration';
  return `${minutes} min`;
}

function forecastBadge(session: PlanSession) {
  if (!session.forecast) return null;
  if (session.forecast.ok === null) return <Tag tone="neutral">FORECAST UNKNOWN</Tag>;
  return session.forecast.ok ? (
    <Tag tone="ok">FITS FORECAST</Tag>
  ) : (
    <Tag tone="warn">WEATHER RISK</Tag>
  );
}

/** Edit form values for an existing session, as the form expects them. */
function valuesFor(session: PlanSession): SessionValues {
  return {
    date: session.date,
    sport: session.sport,
    sessionType: session.sessionType ?? '',
    minutes: session.minutes === null ? '' : String(session.minutes),
    intensity: session.intensity ?? '',
  };
}

function WeekStrip({ state, weekDay }: { state: PlanState; weekDay: string }) {
  const weekHref = (week: string, day?: string) => `/plan?week=${week}${day ? `&day=${day}` : ''}`;
  return (
    <nav aria-label="Week" className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-[13px]">
        <Link
          href={weekHref(state.prevWeek)}
          aria-label="Previous week"
          className="rounded-md border border-[var(--color-line)] px-2 py-1 text-[var(--color-muted)]"
        >
          ←
        </Link>
        <span className="font-mono text-[12px] text-[var(--color-muted)]">{state.weekRange}</span>
        <Link
          href={weekHref(state.nextWeek)}
          aria-label="Next week"
          className="rounded-md border border-[var(--color-line)] px-2 py-1 text-[var(--color-muted)]"
        >
          →
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {state.days.map((day, i) => {
          const active = day.date === weekDay;
          const count = day.sessions.length;
          return (
            <Link
              key={day.date}
              href={weekHref(state.weekStart, day.date)}
              aria-current={active ? 'date' : undefined}
              className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] ${
                active
                  ? 'border-[var(--border-accent)] text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] text-[var(--color-muted)]'
              }`}
            >
              {DAY_LABEL[i]}
              <b className="text-[15px] text-[var(--color-text)]">{Number(day.date.slice(8))}</b>
              <i
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${count ? 'bg-[var(--color-accent)]' : 'bg-transparent'}`}
              />
              <span className="sr-only">{count === 0 ? 'no sessions' : `${count} sessions`}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function SessionCard({ session, weekStart }: { session: PlanSession; weekStart: string }) {
  const label = session.sessionType ?? session.sport;
  return (
    <div className="flex flex-col gap-1 border-b border-[var(--color-line)] py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{label}</p>
        {session.done ? <Tag tone="ok">DONE</Tag> : forecastBadge(session)}
      </div>
      <p className="text-[12px] text-[var(--color-muted)]">
        {session.sport} · {minutesLabel(session.minutes)}
        {session.intensity ? ` · ${INTENSITY_LABEL[session.intensity]}` : ''}
      </p>
      {!session.done && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[13px] text-[var(--color-accent)]">Edit</summary>
          <SessionSheet
            key={`${session.id}|${JSON.stringify(valuesFor(session))}`}
            mode="edit"
            weekStart={weekStart}
            id={session.id}
            initial={valuesFor(session)}
          />
        </details>
      )}
      {!session.done && <DeleteSession id={session.id} label={label} />}
    </div>
  );
}

function SelectedDay({ state }: { state: PlanState }) {
  const day = state.days.find((d) => d.date === state.selectedDay);
  if (day === undefined) return null;
  return (
    <Section title={day.date}>
      <Card>
        {day.sessions.length === 0 ? (
          <p className="text-[13px] text-[var(--color-muted)]">No sessions planned for this day.</p>
        ) : (
          day.sessions.map((s) => (
            <SessionCard key={s.id} session={s} weekStart={state.weekStart} />
          ))
        )}
        <SessionSheet
          key={day.date}
          mode="add"
          weekStart={state.weekStart}
          initial={{ date: day.date, sport: '', sessionType: '', minutes: '', intensity: '' }}
        />
      </Card>
    </Section>
  );
}

function PendingSuggestions({ state }: { state: PlanState }) {
  if (state.pendingSuggestions.length === 0) return null;
  return (
    <Section title="Suggested changes">
      {state.pendingSuggestions.map((s) => (
        <Card key={s.id} className="border-[var(--border-accent)]">
          <p className="text-[12px] text-[var(--color-muted)]">{s.reason}</p>
        </Card>
      ))}
    </Section>
  );
}

function WeekLoad({ state }: { state: PlanState }) {
  const split =
    state.easyPercent === null
      ? 'No intensity set yet.'
      : `Easy ${state.easyPercent}% · hard ${100 - state.easyPercent}%.`;
  return (
    <Section title="Week load">
      <Card>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--color-muted)]">Planned</span>
          <span className="font-mono">{state.totalMinutes} min</span>
        </div>
        <BarChart
          values={state.dayMinutes}
          labels={[...DAY_LABEL]}
          label="Planned minutes per day this week"
        />
        <p className="text-[12px] text-[var(--color-muted)]">
          {split}
          {state.goal ? ` Target 80/20 for ${state.goal.event}.` : ''}
        </p>
        {state.easyPercent !== null && (
          // Visible text, not a hover tooltip: the app runs as a PWA on iPhone, where hover does not exist.
          <p className="text-[11px] text-[var(--color-muted)]">
            Moderate counts as easy. Only hard sessions count toward the hard share.
          </p>
        )}
      </Card>
    </Section>
  );
}

/** The requested day if it is in the week; else today if today is in the week; else the Monday. */
function dayInWeek(day: string, weekStart: string, today: string): string {
  const days = weekDays(weekStart);
  if (days.includes(day)) return day;
  if (days.includes(today)) return today;
  return weekStart;
}

export async function PlanBody({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[]; day?: string | string[] }>;
}) {
  await connection();
  const params = await searchParams;
  const today = localDay(new Date());
  const weekStart = mondayOf(safeDay(firstParam(params.week), mondayOf(today)));
  // A day outside the requested week (e.g. after a prev/next arrow click) falls back to today if it
  // is in the week, otherwise to the Monday, so a day is always selected and the add form shows.
  const selectedDay = dayInWeek(safeDay(firstParam(params.day), today), weekStart, today);
  const state = await getPlanState(await getDb(), { weekStart, selectedDay, now: new Date() });

  const goalTag = state.goal ? state.goal.event : 'No goal set';
  return (
    <>
      <ScreenHeader kicker="Training week" title="Plan" tag={<Tag tone="neutral">{goalTag}</Tag>} />
      <WeekStrip state={state} weekDay={selectedDay} />
      <SelectedDay state={state} />
      <PendingSuggestions state={state} />
      <WeekLoad state={state} />
    </>
  );
}
