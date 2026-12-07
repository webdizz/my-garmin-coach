import {
  barGeometry,
  CHART_H,
  CHART_W,
  lineGeometry,
  type BarBox,
  type LineOpts,
} from './chart-geometry';

/** Week chart: 90px viewport, bars in the top 74px, day labels in the strip below. */
const WEEK_H = 90;
const WEEK_LABEL_Y = 86;
const WEEK_BOX: BarBox = { top: 6, bottom: 74 };

const COLORS = {
  accent: '#c4f24a',
  ok: '#5eead4',
  warn: '#fbbf24',
  bad: '#fb7185',
  blue: '#7cb8ff',
  muted: '#8b9aa8',
} as const;

export type ChartColor = keyof typeof COLORS;

/** Server-rendered SVG line chart. Pure markup, so it needs no client JS. */
export function LineChart({
  data,
  color = 'accent',
  label,
  ...opts
}: { data: readonly (number | null)[]; color?: ChartColor; label: string } & LineOpts) {
  const g = lineGeometry(data, opts);
  const c = COLORS[color];
  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${CHART_H}`}
      role="img"
      aria-label={label}
      className="h-[120px] w-full"
    >
      {g.gridY.map((yy) => (
        <line key={yy} x1="0" x2={CHART_W} y1={yy} y2={yy} stroke="#1b232b" />
      ))}
      {g.bandY && (
        <rect
          x="0"
          width={CHART_W}
          y={g.bandY.top}
          height={g.bandY.height}
          fill={COLORS.ok}
          opacity=".08"
        />
      )}
      <path d={g.area} fill={c} opacity=".07" />
      <path d={g.path} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" />
      {g.hasEnd && <circle cx={g.endX} cy={g.endY} r="4" fill={c} />}
    </svg>
  );
}

/** Server-rendered SVG bar chart for 0–100 load or minutes. */
export function BarChart({
  values,
  labels,
  label,
  highlight,
}: {
  values: readonly number[];
  labels: readonly string[];
  label: string;
  /** Indices drawn in warn colour (for example a hard day). */
  highlight?: readonly number[];
}) {
  const bars = barGeometry(values, 100, WEEK_BOX);
  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${WEEK_H}`}
      role="img"
      aria-label={label}
      className="h-[90px] w-full"
    >
      {bars.map((b, i) => {
        const v = values[i] ?? 0;
        const fill = highlight?.includes(i)
          ? COLORS.warn
          : v >= 90
            ? COLORS.warn
            : v
              ? COLORS.accent
              : '#232d37';
        return (
          <g key={`${labels[i]}-${i}`}>
            <rect
              x={b.x}
              y={b.y}
              width={b.width}
              height={b.height || 2}
              rx="4"
              fill={fill}
              opacity=".8"
            />
            <text
              x={b.x + b.width / 2}
              y={WEEK_LABEL_Y}
              fill={COLORS.muted}
              fontSize="10"
              textAnchor="middle"
              fontFamily="monospace"
            >
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
