'use client';

import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { HrvDay } from '@/trends/hrv-series';

type Band = { low: number; high: number; n: number };

const HEIGHT = 200;

// Canvas cannot read CSS variables, so these mirror design-tokens.css:
// --color-text (axis labels, brightened from muted for legibility) and --color-line (grid, ticks).
const AXIS_TEXT = '#e8eef3';
const AXIS_LINE = '#232d37';
const AXIS_FONT = '13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Month and day only; the year is redundant within a trend range.
const formatDay = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const axisOpts: uPlot.Axis[] = [
  {
    stroke: AXIS_TEXT,
    font: AXIS_FONT,
    grid: { show: false },
    ticks: { stroke: AXIS_LINE, width: 1 },
    values: (_self, splits) => splits.map(formatDay),
  },
  {
    stroke: AXIS_TEXT,
    font: AXIS_FONT,
    grid: { stroke: AXIS_LINE, width: 1 },
    ticks: { stroke: AXIS_LINE, width: 1 },
  },
];

// x = local-midnight epoch seconds of each YYYY-MM-DD; y = value or null (never 0).
function toData(days: ReadonlyArray<HrvDay>, band: Band | null): uPlot.AlignedData {
  const xs = days.map((d) => {
    const [y, m, day] = d.date.split('-').map(Number);
    return new Date(y, m - 1, day).getTime() / 1000;
  });
  const ys = days.map((d) => d.value);
  if (!band) return [xs, ys];
  return [xs, ys, xs.map(() => band.low), xs.map(() => band.high)];
}

function buildOptions(width: number, band: Band | null): uPlot.Options {
  const series: uPlot.Series[] = [
    {},
    { stroke: '#4cc3a1', width: 2, spanGaps: false, points: { show: true } },
  ];
  const opts: uPlot.Options = {
    width,
    height: HEIGHT,
    legend: { show: false },
    cursor: { show: false },
    select: { show: false, left: 0, top: 0, width: 0, height: 0 },
    axes: axisOpts,
    series,
  };
  if (band) {
    const edge = { stroke: 'transparent', width: 0, points: { show: false } };
    series.push(edge, edge);
    opts.bands = [{ series: [3, 2], fill: 'rgba(76,195,161,0.15)' }];
  }
  return opts;
}

export function HrvUplotChart(props: {
  days: ReadonlyArray<HrvDay>;
  band: Band | null;
  ariaLabel: string;
}) {
  const { days, band, ariaLabel } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const latest = useRef({ days, band });
  useEffect(() => {
    latest.current = { days, band };
  });

  // Create once per mount (and per band presence, which changes the series shape).
  const hasBand = band !== null;
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const { days: d, band: b } = latest.current;
    const plot = new uPlot(buildOptions(el.clientWidth, b), toData(d, b), el);
    plotRef.current = plot;
    const ro = new ResizeObserver(() => {
      plot.setSize({ width: el.clientWidth, height: HEIGHT });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [hasBand]);

  useEffect(() => {
    plotRef.current?.setData(toData(days, band));
  }, [days, band]);

  return <div ref={containerRef} role="img" aria-label={ariaLabel} />;
}
