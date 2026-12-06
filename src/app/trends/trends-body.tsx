import Link from 'next/link';
import { connection } from 'next/server';
import { Card, Section, TONE_TEXT } from '@/components/mock-ui';
import { LineChart, LoadChart } from '@/components/mock-charts';
import { firstParam } from '@/lib/search-params';
import { HrvUplotChart } from '@/components/hrv-uplot-chart';
import { ACTIVITIES, TRENDS_HEADLINES, trendsSeries } from '@/mock/screens';
import { loadHrvSeries } from '@/trends/load-hrv';
import { TRENDS_RANGES } from '@/trends/ranges';

/** Range from the URL (?range=7D). Unknown values fall back to 30D, as in the mockup. */
function pickRange(raw: string | undefined) {
  return TRENDS_RANGES.find((r) => r.label === raw?.toUpperCase()) ?? TRENDS_RANGES[1];
}

/** Request-dependent part of the Trends screen: the selected range and its charts. */
export async function TrendsBody({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const { range: rawRange } = await searchParams;
  const range = pickRange(firstParam(rawRange));
  const s = trendsSeries(range.days);
  const h = TRENDS_HEADLINES;
  // The HRV window is "today", which must be computed per request, not at prerender time.
  await connection();
  const hrvLoad = await loadHrvSeries(range.days);
  const hrv = hrvLoad.status === 'ok' ? hrvLoad.series : null;
  const fmt = (v: number) => String(Math.round(v));

  return (
    <>
      <nav aria-label="Range" className="flex gap-1 rounded-lg bg-[var(--color-surface-1)] p-1">
        {TRENDS_RANGES.map((r) => {
          const active = r.label === range.label;
          return (
            <Link
              key={r.label}
              href={`/trends?range=${r.label}`}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 rounded-md py-1.5 text-center text-[13px] font-semibold ${
                active
                  ? 'bg-[var(--color-surface-2)] text-[var(--color-accent)]'
                  : 'text-[var(--color-muted)]'
              }`}
            >
              {r.label}
            </Link>
          );
        })}
      </nav>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-semibold">HRV</p>
          {hrv?.latest && (
            <span className="text-[12px] text-[var(--color-muted)]">
              Latest {fmt(hrv.latest.value)} ms · {hrv.latest.date}
            </span>
          )}
        </div>
        {hrv === null && <p className="text-[13px]">HRV not available right now</p>}
        {hrv?.coverage.withReadings === 0 && (
          <p className="text-[13px]">No HRV readings in this range yet</p>
        )}
        {hrv && hrv.coverage.withReadings > 0 && (
          <HrvUplotChart
            days={hrv.days}
            band={hrv.band}
            ariaLabel={`HRV, last ${range.days} days`}
          />
        )}
        {hrv && (
          <>
            <p className="text-[12px] text-[var(--color-muted)]">
              {hrv.coverage.withReadings} of {hrv.coverage.days} days with readings
            </p>
            <p className="text-[12px] text-[var(--color-muted)]">
              {hrv.band
                ? `Shaded band: your 28-day normal range, ${fmt(hrv.band.low)}–${fmt(hrv.band.high)} ms (from ${hrv.band.n} readings)`
                : `Normal range needs 14 HRV readings in the last 28 days (${hrv.bandReadings} so far).`}
            </p>
          </>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-semibold">VO₂max</p>
          <span className={`text-[12px] ${TONE_TEXT[h.vo2.tone]}`}>
            {h.vo2.value} · {h.vo2.delta}
          </span>
        </div>
        <LineChart data={s.vo2} color="accent" label={`VO2max, last ${range.days} days`} />
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-semibold">Training load</p>
          <span className={`text-[12px] ${TONE_TEXT[h.load.tone]}`}>
            {h.load.value} · {h.load.delta}
          </span>
        </div>
        <LoadChart
          acute={s.acute}
          chronic={s.chronic}
          label={`Training load, last ${range.days} days`}
        />
        <p className="text-[12px] text-[var(--color-muted)]">
          <span className="text-[var(--color-accent)]">■</span> acute 7 d · chronic 28 d
        </p>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-semibold">Resting HR</p>
          <span className={`text-[12px] ${TONE_TEXT[h.rhr.tone]}`}>
            {h.rhr.value} · {h.rhr.delta}
          </span>
        </div>
        <LineChart
          data={s.rhr}
          color="warn"
          min={46}
          max={60}
          label={`Resting HR, last ${range.days} days`}
        />
      </Card>

      <Section title="Activities">
        <Card className="px-3.5">
          <ul className="divide-y divide-[var(--color-line)]">
            {ACTIVITIES.map((a) => (
              <li key={a.name} className="flex items-center gap-3 py-3">
                <span aria-hidden="true" className="text-[20px]">
                  {a.icon}
                </span>
                <div className="flex-1">
                  <p className="text-[14px]">{a.name}</p>
                  <p className="text-[12px] text-[var(--color-muted)]">{a.when}</p>
                </div>
                <p className="text-right text-[11px] text-[var(--color-dimmed)]">{a.stats}</p>
              </li>
            ))}
          </ul>
        </Card>
      </Section>
    </>
  );
}
