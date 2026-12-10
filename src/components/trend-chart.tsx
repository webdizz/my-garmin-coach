'use client';

import { useState, type TouchEvent } from 'react';
import {
  Area,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';

type TrendPoint = { date: string; value: number | null };
type TrendSeries = { name: string; color: string; points: TrendPoint[] };
type TrendBand = { date: string; low: number; high: number };

export interface TrendChartProps {
  ariaLabel: string;
  series: TrendSeries[];
  band?: TrendBand[] | { low: number; high: number } | null;
  referenceZone?: [number, number];
  format: TrendFormat;
}

// Plain data, not a function: a Server Component passes this prop to the client component.
type TrendFormat = { unit?: 'ms' | 'bpm' | 'kg'; decimals: 0 | 1 | 2 };

function formatValue(v: number, f: TrendFormat): string {
  const num = f.decimals === 0 ? String(Math.round(v)) : v.toFixed(f.decimals);
  return f.unit ? `${num} ${f.unit}` : num;
}

const HEIGHT = 200;
// Recharts takes literal colours, not CSS variables; these mirror design-tokens.css.
const AXIS_TEXT = '#e8eef3';
const AXIS_LINE = '#232d37';
const AXIS_FONT = '12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Month and day only; the year is redundant within a trend range.
function formatDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

type Row = Record<string, number | string | null | [number, number]>;

function buildRows(series: TrendSeries[], band: TrendChartProps['band']): Row[] {
  const dates = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.date)))).sort();
  return dates.map((date) => {
    const row: Row = { date };
    series.forEach((s, i) => {
      row[`s${i}`] = s.points.find((p) => p.date === date)?.value ?? null;
    });
    if (Array.isArray(band)) {
      const b = band.find((x) => x.date === date);
      row.band = b ? [b.low, b.high] : null;
    } else if (band) {
      row.band = [band.low, band.high];
    }
    return row;
  });
}

/** The date of the row under the touch, or '' when there is no touch or no rows. */
function dateAtTouch(e: TouchEvent<HTMLDivElement>, rows: Row[]): string {
  const t = [...Array.from(e.touches)].at(0);
  if (!t || rows.length === 0) return '';
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = rect.width > 0 ? (t.clientX - rect.left) / rect.width : 0;
  const idx = Math.round(Math.min(1, Math.max(0, ratio)) * (rows.length - 1));
  return String(rows.at(idx)?.date ?? '');
}

export function TrendChart({ ariaLabel, series, band, referenceZone, format }: TrendChartProps) {
  const rows = buildRows(series, band);
  const [activeDate, setActiveDate] = useState<string | null>(null);

  const pick = (e: TouchEvent<HTMLDivElement>) => {
    setActiveDate(dateAtTouch(e, rows));
  };

  const clear = () => {
    setActiveDate(null);
  };

  const row =
    activeDate === null ? null : (rows.find((r) => String(r.date) === activeDate) ?? null);

  return (
    // Bleed to the card edge: the card pads its content by 16px (p-4), so the chart gets that back.
    <div className="-mx-4">
      <div
        role="img"
        aria-label={ariaLabel}
        style={{ touchAction: 'pan-y' }}
        onTouchStart={pick}
        onTouchMove={pick}
        onTouchEnd={clear}
        onTouchCancel={clear}
      >
        <ResponsiveContainer width="100%" height={HEIGHT}>
          <ComposedChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="date"
              tickFormatter={formatDay}
              // About five date labels across the chart, whatever the range length.
              interval={Math.max(0, Math.floor(rows.length / 5) - 1)}
              padding={{ left: 20, right: 20 }}
              tick={{ fill: AXIS_TEXT, fontSize: 12, fontFamily: AXIS_FONT }}
              stroke={AXIS_LINE}
            />
            <YAxis
              width={56}
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => formatValue(v, format)}
              tick={{ fill: AXIS_TEXT, fontSize: 12, fontFamily: AXIS_FONT }}
              stroke={AXIS_LINE}
            />
            {series.length > 1 && <Legend />}
            {referenceZone && (
              <ReferenceArea
                y1={referenceZone[0]}
                y2={referenceZone[1]}
                fill="rgba(76,195,161,0.15)"
                stroke="none"
              />
            )}
            {band && (
              <Area
                dataKey="band"
                stroke="none"
                fill="rgba(76,195,161,0.15)"
                isAnimationActive={false}
                connectNulls
              />
            )}
            {series.map((s, i) => (
              <Line
                key={s.name}
                dataKey={`s${i}`}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                dot={{ r: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div data-testid="trend-readout" style={{ color: AXIS_TEXT, minHeight: '1.5em' }}>
        {row && (
          <>
            <span>{String(row.date)}</span>
            {series.map((s, i) => {
              const v = new Map(Object.entries(row)).get(`s${i}`);
              return typeof v === 'number' ? (
                <span key={s.name} style={{ color: s.color, marginLeft: 8 }}>
                  {series.length > 1 ? `${s.name} ` : ''}
                  {formatValue(v, format)}
                </span>
              ) : null;
            })}
          </>
        )}
      </div>
    </div>
  );
}
