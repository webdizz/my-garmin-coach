import { barGeometry, CHART_W, type BarBox } from './chart-geometry';

/** Week chart: 90px viewport, bars in the top 74px, day labels in the strip below. */
const WEEK_H = 90;
const WEEK_LABEL_Y = 86;
const WEEK_BOX: BarBox = { top: 6, bottom: 74 };

const COLORS = {
  accent: '#c4f24a',
  warn: '#fbbf24',
  muted: '#8b9aa8',
} as const;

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
