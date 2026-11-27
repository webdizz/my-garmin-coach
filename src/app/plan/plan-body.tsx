import Link from 'next/link';
import { BarChart } from '@/components/mock-charts';
import { Card, Section, Tag } from '@/components/mock-ui';
import { firstParam } from '@/lib/search-params';
import { hardSharePercent, PLAN } from '@/mock/screens';

/** Index of the day the URL asks for, falling back to Thursday as in the mockup. */
function pickIndex(raw: string | undefined): number {
  const i = PLAN.week.findIndex((d) => d.weekday.toLowerCase() === raw?.toLowerCase());
  return i === -1 ? 3 : i;
}

/** Request-dependent part of the Plan screen: the selected day and the week load. */
export async function PlanBody({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const { day } = await searchParams;
  const selected = PLAN.week.at(pickIndex(firstParam(day))) ?? PLAN.week[3];
  const totalMinutes = PLAN.week.reduce((sum, d) => sum + d.minutes, 0);
  const sessions = PLAN.week.filter((d) => d.minutes > 0).length;
  const hard = hardSharePercent(PLAN.week);

  return (
    <>
      <nav aria-label="Week" className="grid grid-cols-7 gap-1">
        {PLAN.week.map((d) => {
          const active = d.weekday === selected.weekday;
          return (
            <Link
              key={d.weekday}
              href={`/plan?day=${d.weekday.toLowerCase()}`}
              aria-current={active ? 'date' : undefined}
              className={`flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] ${
                active
                  ? 'border-[var(--border-accent)] text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] text-[var(--color-muted)]'
              }`}
            >
              {d.weekday}
              <b className="text-[15px] text-[var(--color-text)]">{d.dayOfMonth}</b>
              <i
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  d.intensity === 'hard'
                    ? 'bg-[var(--color-warn)]'
                    : d.intensity === 'easy'
                      ? 'bg-[var(--color-accent)]'
                      : 'bg-[var(--color-line)]'
                }`}
              />
            </Link>
          );
        })}
      </nav>

      <Card className="border-[var(--border-accent)]">
        <div className="flex items-center justify-between">
          <p className="font-semibold">{PLAN.suggestion.title}</p>
          <Tag tone="accent">{PLAN.suggestion.tag}</Tag>
        </div>
        <p className="my-1 text-[12px] text-[var(--color-muted)]">{PLAN.suggestion.body}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-[13px] font-semibold text-black"
          >
            Apply
          </button>
          <button
            type="button"
            className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[13px]"
          >
            Keep
          </button>
        </div>
      </Card>

      <Section title={selected.fullName}>
        <Card>
          {selected.minutes > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[16px] font-semibold">{selected.title}</p>
                <Tag tone={selected.weatherRisk ? 'warn' : 'ok'}>
                  {selected.weatherRisk ? 'WEATHER RISK' : 'FITS SLOT'}
                </Tag>
              </div>
              <p className="mt-1 text-[12px] text-[var(--color-muted)]">
                {selected.minutes} min · {selected.zone} · {selected.slot} · {selected.weather}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[13px]"
                >
                  Move
                </button>
                <button
                  type="button"
                  disabled
                  title="Coach is not available yet"
                  className="rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-dimmed)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Ask
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="font-semibold">{selected.title}</p>
              <p className="mt-1 text-[12px] text-[var(--color-muted)]">
                Recovery day.{selected.slot ? ` Slot ${selected.slot} · ${selected.weather}` : ''}
              </p>
            </>
          )}
        </Card>
      </Section>

      <Section title="Week load">
        <Card>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[var(--color-muted)]">Planned</span>
            <span className="font-mono">
              {totalMinutes} min · {sessions} sessions
            </span>
          </div>
          <BarChart
            values={PLAN.week.map((d) => d.minutes)}
            labels={PLAN.week.map((d) => d.weekday)}
            highlight={PLAN.week.flatMap((d, i) => (d.intensity === 'hard' ? [i] : []))}
            label="Planned minutes per day this week"
          />
          <p className="text-[12px] text-[var(--color-muted)]">
            Easy {100 - hard}% · hard {hard}%. Target 80/20 from your profile.
          </p>
        </Card>
      </Section>
    </>
  );
}
