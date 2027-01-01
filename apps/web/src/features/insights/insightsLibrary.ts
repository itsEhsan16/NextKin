import type { InsightsRange, InsightsStat } from '@nextkin/shared/models';

export const RANGES: readonly InsightsRange[] = ['7d', '30d', '90d'];

const PREVIOUS: Record<InsightsRange, string> = {
  '7d': 'the 7 days before',
  '30d': 'the 30 days before',
  '90d': 'the 90 days before',
};

/** "4 more than the 30 days before": a plain count, since a percentage of a few means little. */
export function comparedLine({ value, previous }: InsightsStat, range: InsightsRange): string {
  const change = value - previous;
  if (change === 0) return `Same as ${PREVIOUS[range]}`;
  return `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than ${PREVIOUS[range]}`;
}

/** The chart tooltip's caption (462:28) for the window's total. */
export const TOTAL_CAPTION = 'Applications sent';

const STEPS = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100, 200, 250, 500, 1000];

/** The chart's ceiling: three even steps, so every gridline is a whole, round number. */
export function chartCeiling(max: number): number {
  const needed = max / 3;
  return 3 * (STEPS.find((step) => step >= needed) ?? Math.ceil(needed / 1000) * 1000);
}

/**
 * A smooth path through the points (462:23), as a monotone cubic so the curve never overshoots a
 * plateau into a dip the data doesn't have.
 */
export function smoothPath(points: readonly { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return '';
  const first = points[0]!;
  if (n === 1) return `M${first.x},${first.y}`;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    slopes.push((b.y - a.y) / (b.x - a.x));
  }
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0]!;
    if (i === n - 1) return slopes[n - 2]!;
    const before = slopes[i - 1]!;
    const after = slopes[i]!;
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  let d = `M${first.x},${first.y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const third = (b.x - a.x) / 3;
    d += ` C${a.x + third},${a.y + tangents[i]! * third} ${b.x - third},${b.y - tangents[i + 1]! * third} ${b.x},${b.y}`;
  }
  return d;
}
