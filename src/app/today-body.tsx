import type { ReactNode } from 'react';
import type { Tone } from '@/mock/screens';
import { Card, Screen, ScreenHeader, Section, Tag, TONE_TEXT } from '@/components/mock-ui';
import { LineChart } from '@/components/mock-charts';
import type { Signal, ReadinessComponent, ReadinessLabel } from '@/metrics/types';
import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import { formatLocal } from '@/you/format';
import {
  deltaTone,
  formatBpm,
  formatClock,
  formatDelta,
  formatHoursMinutes,
  formatMs,
  type DeltaTone,
} from '@/today/format';
import type { TodayState } from '@/today/state';
import { whyText } from '@/today/why';

/** Today screen body (GC-14). Pure markup from a `TodayState`: no data access, so the render states are testable. */

const SYNC_TAG: Record<TodayState['sync']['state'], { label: string; tone: Tone }> = {
  never: { label: 'NO SYNC', tone: 'neutral' },
  running: { label: 'SYNCING', tone: 'accent' },
  ok: { label: 'SYNCED', tone: 'ok' },
  error: { label: 'SYNC FAILED', tone: 'bad' },
};

const LABEL_TONE: Record<ReadinessLabel, Tone> = {
  ready: 'ok',
  'good to train': 'ok',
  'take it easy': 'warn',
  rest: 'bad',
};

const INPUT_NAMES = ['hrv', 'rhr', 'sleep', 'load'] as const;
const INPUT_LABEL: Record<(typeof INPUT_NAMES)[number], string> = {
  hrv: 'HRV',
  rhr: 'Resting HR',
  sleep: 'Sleep',
  load: 'Training load',
};

const SIGNAL_TITLE: Record<Signal['kind'], string> = {
  rhr_up: 'Resting HR trending up',
  hrv_down: 'HRV below your baseline',
  rhr_up_hrv_down: 'Resting HR up while HRV is down',
  load_spike: 'Training load spike',
  sleep_short: 'Short sleep',
};

const SIGNAL_TAG: Record<Signal['severity'], { label: string; tone: Tone }> = {
  info: { label: 'INFO', tone: 'neutral' },
  watch: { label: 'WATCH', tone: 'warn' },
  alert: { label: 'ALERT', tone: 'bad' },
};

const RING_RADIUS = 34;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function Ring({ score }: { score: number | null }) {
  const dash = score === null ? 0 : (score / 100) * RING_LENGTH;
  return (
    <svg
      width="84"
      height="84"
      viewBox="0 0 84 84"
      role="img"
      aria-label={score === null ? 'Readiness not available' : `Readiness ${score} of 100`}
    >
      <circle cx="42" cy="42" r={RING_RADIUS} fill="none" stroke="#1d2a22" strokeWidth="8" />
      <circle
        cx="42"
        cy="42"
        r={RING_RADIUS}
        fill="none"
        stroke="#c4f24a"
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${dash.toFixed(1)} ${RING_LENGTH.toFixed(1)}`}
        transform="rotate(-90 42 42)"
      />
    </svg>
  );
}

function inputValue(c: ReadinessComponent): string {
  switch (c.name) {
    case 'hrv':
      return formatMs(c.value);
    case 'rhr':
      return formatBpm(c.value);
    case 'sleep':
      return formatHoursMinutes(c.value * 3600);
    case 'load':
      return c.value.toFixed(2);
  }
}

function inputBaseline(c: ReadinessComponent): string {
  if (c.baseline === null) return '';
  if (c.name === 'hrv') return ` · 7-day baseline ${formatMs(c.baseline)}`;
  if (c.name === 'rhr') return ` · 7-day baseline ${formatBpm(c.baseline)}`;
  return '';
}

/** Clock glyph for a value still waiting on its sleep-start reading. */
function PendingClock() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      role="img"
      aria-label="Overnight gain pending"
      className="mt-1 text-[var(--color-muted)]"
    >
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 7v5l3 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Tile({
  label,
  value,
  unit,
  extra,
  detail,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  extra?: ReactNode;
  detail: string;
  tone: DeltaTone;
}) {
  return (
    <Card className="p-3">
      <p className="text-[11px] uppercase tracking-wide text-[var(--color-muted)]">{label}</p>
      <p className="mt-1 text-[22px] font-semibold">
        {value}
        {unit && (
          <small className="text-[12px] font-normal text-[var(--color-muted)]"> {unit}</small>
        )}
      </p>
      {extra}
      <p className={`mt-1 text-[11px] ${TONE_TEXT[tone]}`}>{detail}</p>
    </Card>
  );
}

/** Wake and bedtime as HH:MM–HH:MM; a lone time shows on its own, and a dash only when both are missing. */
function sleepTimingValue(startMs: number | null, endMs: number | null): string {
  const start = startMs === null ? null : formatClock(startMs);
  const end = endMs === null ? null : formatClock(endMs);
  if (start !== null && end !== null) return `${start}–${end}`;
  return start ?? end ?? '—';
}

/** Sleep window length as `7h15` from start and end; null unless both exist and span is 1 minute to 24 hours. */
function sleepDurationValue(startMs: number | null, endMs: number | null): string | null {
  if (startMs === null || endMs === null) return null;
  const seconds = (endMs - startMs) / 1000;
  if (seconds < 60 || seconds > 24 * 3600) return null;
  return formatHoursMinutes(seconds);
}

function evidenceText(e: Signal['evidence'][number]): string {
  return `${e.metric.replace(/_/g, ' ')} ${Math.round(e.value * 10) / 10} ${e.unit}`;
}

export function TodayBody({
  state,
  banner,
  footer,
}: {
  state: TodayState;
  /** Slot for the Garmin key banner, rendered by the page. */
  banner?: ReactNode;
  /** Slot for controls rendered below the screen. */
  footer?: ReactNode;
}) {
  const { readiness, tiles, load, sync, rhr } = state;
  const syncTag = SYNC_TAG[sync.state];
  const scoreTone = readiness.label ? LABEL_TONE[readiness.label] : 'neutral';
  const hrvDelta = tiles.hrv.delta;
  const rhrDelta = tiles.rhr.delta;
  const vo2 = tiles.vo2max;
  const sleepTiming = tiles.sleepTiming;
  const sleepDuration = sleepDurationValue(sleepTiming.startMs, sleepTiming.endMs);

  return (
    <Screen>
      <ScreenHeader
        kicker={state.dateLabel}
        title={state.greeting}
        tag={<Tag tone={syncTag.tone}>{syncTag.label}</Tag>}
      />
      <p className="flex items-center gap-2 text-[12px] text-[var(--color-muted)]">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--color-ok)]" />
        {sync.lastSuccessAt ? `Pulled ${formatLocal(sync.lastSuccessAt)}` : 'Not pulled yet'} · next
        pull {formatLocal(sync.nextPullAt)}
      </p>
      {sync.state === 'never' && (
        <p className="text-[12px] text-[var(--color-muted)]">
          No sync yet. The first pull fills this screen.
        </p>
      )}
      {banner}

      <Section title="Today's call">
        <Card>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[56px] font-semibold leading-none">{readiness.score ?? '—'}</p>
              <p className="mt-2 text-[12px] text-[var(--color-muted)]">
                Readiness ·{' '}
                <span className={TONE_TEXT[scoreTone]}>{readiness.label ?? 'not enough data'}</span>
              </p>
            </div>
            <Ring score={readiness.score} />
          </div>

          <ul className="mt-4 flex flex-col gap-2 text-[13px]">
            {INPUT_NAMES.map((name) => {
              const c = readiness.components.find((x) => x.name === name);
              return (
                <li key={name} className="flex justify-between gap-3">
                  <span className="text-[var(--color-muted)]">{INPUT_LABEL[name]}</span>
                  {c ? (
                    <span className="text-right">
                      {inputValue(c)}
                      <span className="text-[var(--color-muted)]">
                        {inputBaseline(c)} · {Math.round(c.weight * 100)}%
                      </span>
                    </span>
                  ) : (
                    <span className="text-right text-[var(--color-muted)]">
                      no data yet · not weighted
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="mt-3 rounded-md bg-[var(--color-surface-2)] p-3 text-[13px] text-[var(--color-muted)]">
            <span className="font-semibold text-[var(--color-text)]">Why: </span>
            {whyText(readiness)}
          </p>
          {load.ratio === null && (
            <p className="mt-2 text-[12px] text-[var(--color-muted)]">
              Training load ratio not available yet: it needs enough activity history.
            </p>
          )}
        </Card>
      </Section>

      <Section title="Overnight">
        <div className="grid grid-cols-2 gap-3">
          <Tile
            label="HRV"
            value={tiles.hrv.value === null ? '—' : String(Math.round(tiles.hrv.value))}
            unit="ms"
            detail={
              tiles.hrv.value === null
                ? 'No HRV for today yet'
                : formatDelta(hrvDelta, 'vs baseline', 'ms')
            }
            tone={deltaTone(hrvDelta, true)}
          />
          <Tile
            label="Resting HR"
            value={tiles.rhr.value === null ? '—' : String(Math.round(tiles.rhr.value))}
            unit="bpm"
            detail={
              tiles.rhr.value === null
                ? 'No resting HR for today yet'
                : formatDelta(rhrDelta, 'vs baseline', 'bpm')
            }
            tone={deltaTone(rhrDelta, false)}
          />
          <Tile
            label="Sleep"
            value={formatHoursMinutes(tiles.sleep.seconds)}
            unit=""
            detail={
              tiles.sleep.seconds === null
                ? 'No sleep recorded for today yet'
                : `score ${tiles.sleep.score ?? '—'} · deep ${formatHoursMinutes(tiles.sleep.deepSeconds)}`
            }
            tone="neutral"
          />
          <Tile
            label="Sleep timing"
            value={sleepDuration ?? sleepTimingValue(sleepTiming.startMs, sleepTiming.endMs)}
            unit=""
            extra={
              sleepDuration !== null && (
                <>
                  <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    {sleepTimingValue(sleepTiming.startMs, sleepTiming.endMs)}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    Time in bed from first to last timestamp; arrow compares bedtime with your
                    usual.
                  </p>
                </>
              )
            }
            detail={
              sleepTiming.startMs === null && sleepTiming.endMs === null
                ? 'No sleep timing for today yet'
                : sleepTiming.bedtimeDeltaMin !== null
                  ? formatDelta(Math.round(sleepTiming.bedtimeDeltaMin), 'vs usual bedtime', 'min')
                  : 'Bedtime usual needs 4 nights'
            }
            tone={sleepTiming.tone}
          />
          <Tile
            label="Body battery"
            value={tiles.battery.wake === null ? '—' : String(Math.round(tiles.battery.wake))}
            unit={tiles.battery.wake === null ? '' : 'at wake'}
            extra={
              tiles.battery.wake !== null && tiles.battery.gain === null ? (
                <PendingClock />
              ) : undefined
            }
            detail={
              tiles.battery.wake === null
                ? 'No body battery for last night yet'
                : formatDelta(tiles.battery.gain, 'overnight')
            }
            tone="neutral"
          />
          <Tile
            label="VO₂max"
            value={vo2.value === null ? '—' : vo2.value.toFixed(1)}
            unit="ml/kg/min"
            detail={
              vo2.value === null
                ? 'No VO₂max reading yet'
                : formatDelta(vo2.delta30d, 'in 30 d') || `last reading ${vo2.date}`
            }
            tone={deltaTone(vo2.delta30d, true)}
          />
        </div>
      </Section>

      <Section title="Signals">
        {state.signals.length === 0 ? (
          <Card>
            <p className="text-[13px] text-[var(--color-muted)]">
              No signals. Nothing in the recent data crosses a watch threshold.
            </p>
          </Card>
        ) : (
          state.signals.map((s) => (
            <Card key={s.kind}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{SIGNAL_TITLE[s.kind]}</p>
                <Tag tone={SIGNAL_TAG[s.severity].tone}>{SIGNAL_TAG[s.severity].label}</Tag>
              </div>
              <p className="mt-1 text-[12px] text-[var(--color-muted)]">{s.note}</p>
              <p className="mt-2 font-mono text-[11px] text-[var(--color-dimmed)]">
                {s.evidence.map(evidenceText).join(' · ')}
              </p>
            </Card>
          ))
        )}
      </Section>

      <Card>
        <p className="mb-2 text-[12px] text-[var(--color-muted)]">
          Resting HR, last 30 days
          {rhr.band ? ' · shaded: your 7-day range' : ''}
        </p>
        {rhr.values.every((v) => v === null) ? (
          <p className="text-[13px] text-[var(--color-muted)]">
            No resting HR in the last 30 days.
          </p>
        ) : (
          <LineChart
            data={rhr.values}
            color="warn"
            min={rhr.min}
            max={rhr.max}
            band={rhr.band ?? undefined}
            label="Resting HR, last 30 days"
          />
        )}
      </Card>

      <p className="text-center text-[11px] text-[var(--color-dimmed)]">{INFORMATIONAL_NOTE}</p>
      {footer}
    </Screen>
  );
}
