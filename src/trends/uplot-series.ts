import type { Point } from '@/db/repos/bucket';

// uPlot columns: x = local-midnight epoch seconds of each YYYY-MM-DD; y = value or null (never 0).
// Local midnight, not UTC, matches src/components/hrv-uplot-chart.tsx.
export function toUplotColumns(points: Point[]): [x: number[], y: Array<number | null>] {
  const x = points.map((p) => {
    const [y, m, d] = p.date.split('-').map(Number);
    return new Date(y, m - 1, d).getTime() / 1000;
  });
  const y = points.map((p) => p.value);
  return [x, y];
}
