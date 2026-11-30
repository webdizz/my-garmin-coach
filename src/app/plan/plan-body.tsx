import Link from 'next/link';
import { connection } from 'next/server';
import { BarChart } from '@/components/mock-charts';
import { Card, ScreenHeader, Section, Tag } from '@/components/mock-ui';
import { getDb } from '@/db';
import { parseDay, mondayOf } from '@/db/repos/day';
import { firstParam } from '@/lib/search-params';
import { PickOption, UndoPick } from '@/plan/actions';
import { INTENSITY_LABEL } from '@/plan/format';
import { getPlanState, type PlanActivity, type PlanState } from '@/plan/state';
import { weekDays } from '@/plan/week';
import { getTodayOptions, type TodayOptionsState } from '@/plan/recommend/state';
import type { TodayOption } from '@/plan/recommend/options';
import type { Evidence } from '@/metrics/types';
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

/** Same text format as the Today screen's evidence list. */
function evidenceText(e: Evidence): string {
  return `${e.metric.replace(/_/g, ' ')} ${Math.round(e.value * 10) / 10} ${e.unit}`;
}

function OptionCard({
  option,
  todayPick,
}: {
  option: TodayOption;
  todayPick: PlanState['todayPick'];
}) {
  const picked = todayPick !== null && todayPick.id === option.id;
  const open = picked && todayPick.status !== 'done';
  return (
    <div className="flex flex-col gap-1 border-b border-[var(--color-line)] py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{option.label}</p>
        <div className="flex gap-1">
          {option.source === 'explore' && <Tag tone="accent">NEW</Tag>}
          {picked && <Tag tone="ok">{todayPick.status === 'done' ? 'DONE' : 'PICKED'}</Tag>}
        </div>
      </div>
      <p className="text-[12px] text-[var(--color-muted)]">
        {INTENSITY_LABEL[option.intensity]}
        {option.durationS !== null ? ` · ${Math.round(option.durationS / 60)} min` : ''}
      </p>
      <p className="text-[13px]">{option.reason}</p>
      {option.evidence.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[13px] text-[var(--color-accent)]">
            Numbers used
          </summary>
          <p className="text-[12px] text-[var(--color-muted)]">
            {option.evidence.map(evidenceText).join(' · ')}
          </p>
        </details>
      )}
      {open ? <UndoPick /> : picked ? null : <PickOption id={option.id} label={option.label} />}
    </div>
  );
}

function TodayCard({
  today,
  todayPick,
}: {
  today: TodayOptionsState;
  todayPick: PlanState['todayPick'];
}) {
  // A pick whose option is no longer offered (the ceiling moved after a sync) still shows, with Undo.
  const stale = todayPick !== null && !today.options.some((o) => o.id === todayPick.id);
  return (
    <Section title="Today">
      <Card>
        <p className="text-[12px] text-[var(--color-muted)]">
          {today.ceiling.causes.length > 0
            ? `Limit: ${today.ceiling.max}. ${today.ceiling.causes.join(', ')}.`
            : `Limit: ${today.ceiling.max}. No limits today.`}
        </p>
        {today.note && (
          <p role="note" className="text-[12px] text-[var(--color-warn)]">
            {today.note}
          </p>
        )}
        {stale && todayPick.status !== 'done' && (
          <div className="flex flex-col gap-1 border-b border-[var(--color-line)] py-3">
            <p className="text-[13px]">
              Your pick: {todayPick.family}
              {todayPick.minutes !== null ? ` · ${todayPick.minutes} min` : ''}
            </p>
            <UndoPick />
          </div>
        )}
        {today.options.map((option) => (
          <OptionCard key={option.id} option={option} todayPick={todayPick} />
        ))}
        {todayPick?.status === 'done' && (
          <p className="pt-2 text-[12px] text-[var(--color-muted)]">
            Matched to a recorded activity.
          </p>
        )}
      </Card>
    </Section>
  );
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
          const count = day.activities.length;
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
              <span className="sr-only">
                {count === 0 ? 'no activities' : `${count} activities`}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function ActivityRow({ activity }: { activity: PlanActivity }) {
  const label = activity.family ?? activity.typeKey ?? 'Activity';
  const distance = activity.distanceKm === null ? '' : ` · ${activity.distanceKm} km`;
  return (
    <div className="flex flex-col gap-1 border-b border-[var(--color-line)] py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{label}</p>
        {activity.matchedPick && <Tag tone="ok">MATCHED PICK</Tag>}
      </div>
      <p className="text-[12px] text-[var(--color-muted)]">
        {minutesLabel(activity.minutes)}
        {distance}
        {activity.intensity ? ` · ${INTENSITY_LABEL[activity.intensity]}` : ''}
      </p>
    </div>
  );
}

function SelectedDay({ state }: { state: PlanState }) {
  const day = state.days.find((d) => d.date === state.selectedDay);
  if (day === undefined) return null;
  const isPast = day.date <= state.today;
  const pick = state.todayPick && day.date === state.today ? state.todayPick : null;
  return (
    <Section title={day.date}>
      <Card>
        {pick && (
          <p className="border-b border-[var(--color-line)] pb-2 text-[13px]">
            Open pick: {pick.family}
            {pick.minutes !== null ? ` · ${pick.minutes} min` : ''}
            {pick.status === 'done' ? ' · matched' : ''}
          </p>
        )}
        {day.activities.length === 0 ? (
          <p className="text-[13px] text-[var(--color-muted)]">
            {isPast ? 'No activities recorded.' : 'Nothing yet.'}
          </p>
        ) : (
          day.activities.map((a) => <ActivityRow key={a.id} activity={a} />)
        )}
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
      ? 'No intensity recorded yet.'
      : `Easy ${state.easyPercent}% · hard ${100 - state.easyPercent}%.`;
  return (
    <Section title="Week load">
      <Card>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--color-muted)]">Done</span>
          <span className="font-mono">{state.totalMinutes} min</span>
        </div>
        <BarChart
          values={state.dayMinutes}
          labels={[...DAY_LABEL]}
          label="Recorded minutes per day this week"
        />
        <p className="text-[12px] text-[var(--color-muted)]">
          {split}
          {state.goal ? ` Target 80/20 for ${state.goal.event}.` : ''}
        </p>
        {state.easyPercent !== null && (
          // Visible text, not a hover tooltip: the app runs as a PWA on iPhone, where hover does not exist.
          <p className="text-[11px] text-[var(--color-muted)]">
            Moderate counts as easy. Only hard activities count toward the hard share.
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
  const now = new Date();
  const today = localDay(now);
  const weekStart = mondayOf(safeDay(firstParam(params.week), mondayOf(today)));
  // A day outside the requested week (e.g. after a prev/next arrow click) falls back to today if it
  // is in the week, otherwise to the Monday, so a day is always selected.
  const selectedDay = dayInWeek(safeDay(firstParam(params.day), today), weekStart, today);
  const db = await getDb();
  const [state, options] = await Promise.all([
    getPlanState(db, { weekStart, selectedDay, now }),
    getTodayOptions(db, { now }),
  ]);

  const goalTag = state.goal ? state.goal.event : 'No goal set';
  return (
    <>
      <ScreenHeader kicker="Training week" title="Plan" tag={<Tag tone="neutral">{goalTag}</Tag>} />
      <TodayCard today={options} todayPick={state.todayPick} />
      <WeekStrip state={state} weekDay={selectedDay} />
      <SelectedDay state={state} />
      <PendingSuggestions state={state} />
      <WeekLoad state={state} />
    </>
  );
}
