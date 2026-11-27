import { Suspense } from 'react';
import { LockControls } from '@/components/lock-controls';
import {
  Card,
  Screen,
  ScreenHeader,
  Section,
  SampleNote,
  Tag,
  TONE_TEXT,
} from '@/components/mock-ui';
import { LineChart } from '@/components/mock-charts';
import { series } from '@/mock/series';
import { TODAY } from '@/mock/screens';
import HomeKeyStatus from './home-key-status';
import Link from 'next/link';

export const metadata = { title: 'Today · Garmin Coach' };

/** Today tab (GC-33). Mock data until the sync job and GC-12 metrics land. */
export default function Home() {
  return (
    <Screen>
      <ScreenHeader
        kicker={TODAY.dateLabel}
        title="Good morning"
        tag={<Tag tone="ok">SYNCED</Tag>}
      />
      <p className="flex items-center gap-2 text-[12px] text-[var(--color-muted)]">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--color-ok)]" />
        Pulled {TODAY.pulledAt} · next pull {TODAY.nextPullAt}
      </p>
      <Suspense fallback={null}>
        <HomeKeyStatus />
      </Suspense>

      <Section title="Today's call">
        <Card>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[56px] font-semibold leading-none">{TODAY.readiness}</p>
              <p className="mt-2 text-[12px] text-[var(--color-muted)]">
                Readiness · <span className={TONE_TEXT.ok}>{TODAY.readinessLabel}</span>
              </p>
            </div>
            <svg
              width="84"
              height="84"
              viewBox="0 0 84 84"
              role="img"
              aria-label="Readiness 72 of 100"
            >
              <circle cx="42" cy="42" r="34" fill="none" stroke="#1d2a22" strokeWidth="8" />
              <circle
                cx="42"
                cy="42"
                r="34"
                fill="none"
                stroke="#c4f24a"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray="154 214"
                transform="rotate(-90 42 42)"
              />
            </svg>
          </div>
          <p className="mt-4 text-[15px] font-semibold">{TODAY.call.title}</p>
          <p className="text-[12px] text-[var(--color-muted)]">{TODAY.call.detail}</p>
          <p className="mt-3 rounded-md bg-[var(--color-surface-2)] p-3 text-[13px] text-[var(--color-muted)]">
            <span className="font-semibold text-[var(--color-text)]">Why: </span>
            {TODAY.call.why}
          </p>
        </Card>
      </Section>

      <Section title="Overnight">
        <div className="grid grid-cols-2 gap-3">
          {TODAY.metrics.map((m) => (
            <Card key={m.key} className="p-3">
              <p className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">
                {m.label}
              </p>
              <p className="mt-1 text-[22px] font-semibold">
                {m.value}
                <small className="text-[12px] font-normal text-[var(--color-muted)]">
                  {m.unit}
                </small>
              </p>
              <p className={`mt-1 text-[11px] ${TONE_TEXT[m.tone]}`}>{m.delta}</p>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="Signals">
        {TODAY.signals.map((s) => (
          <Card key={s.title}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{s.title}</p>
              <Tag tone={s.tone}>{s.tag}</Tag>
            </div>
            <p className="mt-1 text-[12px] text-[var(--color-muted)]">{s.body}</p>
            {s.action && (
              <Link
                href={s.action.href}
                className="mt-3 inline-block rounded-md border border-[var(--color-line)] px-3 py-1.5 text-[13px]"
              >
                {s.action.label}
              </Link>
            )}
          </Card>
        ))}
      </Section>

      <Card>
        <p className="mb-2 text-[12px] text-[var(--color-muted)]">Resting HR, last 30 days</p>
        <LineChart
          data={series(30, 52, 4, 2, 11)}
          color="warn"
          min={46}
          max={60}
          label="Resting HR, last 30 days"
        />
      </Card>

      <SampleNote />
      <div>
        <LockControls />
      </div>
    </Screen>
  );
}
