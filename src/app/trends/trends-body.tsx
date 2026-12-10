import { connection } from 'next/server';
import { Card, Section } from '@/components/mock-ui';
import { RangeControl } from '@/components/range-control';
import { firstParam } from '@/lib/search-params';
import { TrendChart } from '@/components/trend-chart';
import { ACTIVITIES } from '@/mock/screens';
import { loadHrvSeries } from '@/trends/load-hrv';
import { loadRestingHrSeries } from '@/trends/load-resting-hr';
import { loadTrainingLoadSeries } from '@/trends/load-training-load';
import { loadWeightSeries } from '@/trends/load-weight';
import { loadVo2maxSeries } from '@/trends/load-vo2max';
import { pickRange } from '@/trends/ranges';

const VO2_COLORS = ['#c4f24a', '#7cb8ff', '#fbbf24', '#fb7185'];

/** Request-dependent part of the Trends screen: the selected range and its charts. */
export async function TrendsBody({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const { range: rawRange } = await searchParams;
  const range = pickRange(firstParam(rawRange));
  // The HRV window is "today", which must be computed per request, not at prerender time.
  await connection();
  const [hrvLoad, vo2Load, load, rhrLoad, weightLoad] = await Promise.all([
    loadHrvSeries(range.days),
    loadVo2maxSeries(range.days),
    loadTrainingLoadSeries(range.days),
    loadRestingHrSeries(range.days),
    loadWeightSeries(range.days),
  ]);
  const vo2Series =
    vo2Load.status === 'ok'
      ? Object.entries(vo2Load.bySport)
          .filter(([, pts]) => pts.some((p) => p.value !== null))
          .map(([name, points], i) => ({ name, color: VO2_COLORS[i % VO2_COLORS.length], points }))
      : [];
  const hrv = hrvLoad.status === 'ok' ? hrvLoad.series : null;
  const loadHasRatio = load.status === 'ok' && load.points.some((p) => p.ratio !== null);
  const fmt = (v: number) => String(Math.round(v));

  return (
    <>
      <RangeControl active={range.key} />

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
          <TrendChart
            key={range.key}
            ariaLabel={`HRV, last ${range.days} days`}
            series={[{ name: 'HRV', color: '#4cc3a1', points: hrv.days }]}
            band={hrv.band}
            format={{ unit: 'ms', decimals: 0 }}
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
        <p className="font-semibold">VO₂max</p>
        {vo2Load.status === 'error' && (
          <p className="text-[13px]">VO₂max not available right now</p>
        )}
        {vo2Series.length === 0 && vo2Load.status === 'ok' && (
          <p className="text-[13px]">No VO₂max readings in this range yet</p>
        )}
        {vo2Series.length > 0 && (
          <>
            <TrendChart
              key={range.key}
              ariaLabel={`VO2max, last ${range.days} days`}
              series={vo2Series}
              format={{ decimals: 1 }}
            />
            <p className="text-[12px] text-[var(--color-muted)]">
              {vo2Series.map((x) => x.name).join(' · ')}
            </p>
          </>
        )}
      </Card>

      <Card>
        <p className="font-semibold">Training load</p>
        {load.status === 'error' && (
          <p className="text-[13px]">Training load not available right now</p>
        )}
        {load.status === 'ok' && !loadHasRatio && (
          <p className="text-[13px]">Not enough training history yet</p>
        )}
        {loadHasRatio && (
          <>
            <TrendChart
              key={range.key}
              ariaLabel={`Training load, last ${load.displayDays} days`}
              series={[
                {
                  name: 'Load ratio',
                  color: '#c4f24a',
                  points: load.points.map((p) => ({ date: p.date, value: p.ratio })),
                },
              ]}
              referenceZone={[0.8, 1.3]}
              format={{ decimals: 2 }}
            />
            <p className="text-[12px] text-[var(--color-muted)]">
              Acute 7 d ÷ chronic 28 d; shaded 0.8–1.3 is a reference range, not a baseline.
            </p>
          </>
        )}
        {load.status === 'ok' && load.noteRequired && (
          <p className="text-[12px] text-[var(--color-muted)]">
            Training load shows the last {load.displayDays} days.
          </p>
        )}
      </Card>

      <Card>
        <p className="font-semibold">Resting HR</p>
        {rhrLoad.status === 'error' && (
          <p className="text-[13px]">Resting HR not available right now</p>
        )}
        {rhrLoad.status === 'ok' && rhrLoad.coverage.withReadings === 0 && (
          <p className="text-[13px]">No resting HR readings in this range yet</p>
        )}
        {rhrLoad.status === 'ok' && rhrLoad.coverage.withReadings > 0 && (
          <TrendChart
            key={range.key}
            ariaLabel={`Resting HR, last ${range.days} days`}
            series={[
              {
                name: 'Resting HR',
                color: '#fbbf24',
                points: rhrLoad.points.map((p) => ({ date: p.date, value: p.value })),
              },
            ]}
            band={rhrLoad.points.flatMap((p) =>
              p.band ? [{ date: p.date, low: p.band.low, high: p.band.high }] : []
            )}
            format={{ unit: 'bpm', decimals: 0 }}
          />
        )}
        {rhrLoad.status === 'ok' && (
          <p className="text-[12px] text-[var(--color-muted)]">
            {rhrLoad.coverage.withReadings} of {rhrLoad.coverage.days} days with resting HR readings
          </p>
        )}
      </Card>

      <Card>
        <p className="font-semibold">Weight</p>
        {weightLoad.status === 'error' && (
          <p className="text-[13px]">Weight not available right now</p>
        )}
        {weightLoad.status === 'ok' && weightLoad.coverage.withReadings === 0 && (
          <p className="text-[13px]">No weight readings in this range yet</p>
        )}
        {weightLoad.status === 'ok' && weightLoad.coverage.withReadings > 0 && (
          <TrendChart
            key={range.key}
            ariaLabel={`Weight, last ${range.days} days`}
            series={[
              {
                name: 'Weight',
                color: '#7cb8ff',
                points: weightLoad.points.map((p) => ({ date: p.date, value: p.value })),
              },
            ]}
            format={{ unit: 'kg', decimals: 1 }}
          />
        )}
        {weightLoad.status === 'ok' && (
          <p className="text-[12px] text-[var(--color-muted)]">
            {weightLoad.coverage.withReadings} of {weightLoad.coverage.days} days with weight
            readings
          </p>
        )}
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
