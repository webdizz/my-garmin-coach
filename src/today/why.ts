/**
 * The "Why" sentence on the Today screen (GC-14). Deterministic and template-based: no LLM. Every
 * number in it comes from the readiness components, so a wrong value shows next to its baseline.
 */
import type { ReadinessComponent, ReadinessResult } from '../metrics/types';
import { formatBpm, formatHoursMinutes, formatMs, formatPercent } from './format';

function sentence(c: ReadinessComponent): string {
  switch (c.name) {
    case 'hrv': {
      if (c.baseline === null) return `HRV ${formatMs(c.value)} has no 7-day baseline yet.`;
      const pct = ((c.value - c.baseline) / c.baseline) * 100;
      if (formatPercent(pct) === '0%') {
        return `HRV ${formatMs(c.value)} is at your 7-day baseline (${formatMs(c.baseline)}).`;
      }
      // Stryker disable next-line EqualityOperator: pct === 0 already returned above ('0%'), so <= is the same
      const dir = pct < 0 ? 'under' : 'over';
      return `HRV ${formatMs(c.value)} is ${formatPercent(pct)} ${dir} your 7-day baseline (${formatMs(c.baseline)}).`;
    }
    case 'rhr': {
      if (c.baseline === null) return `Resting HR ${formatBpm(c.value)} has no 7-day baseline yet.`;
      const delta = Math.round(c.value - c.baseline);
      if (delta === 0) {
        return `Resting HR ${formatBpm(c.value)} is at your 7-day baseline (${formatBpm(c.baseline)}).`;
      }
      // Stryker disable next-line EqualityOperator: a zero delta already returned above, so >= is the same
      const dir = delta > 0 ? 'above' : 'below';
      return `Resting HR ${formatBpm(c.value)} is ${Math.abs(delta)} bpm ${dir} your 7-day baseline (${formatBpm(c.baseline)}).`;
    }
    case 'sleep': {
      const garmin = c.evidence.find((e) => e.metric === 'sleep_score');
      const score = garmin ? ` Garmin sleep score ${Math.round(garmin.value)}.` : '';
      return `Sleep was ${formatHoursMinutes(c.value * 3600)}.${score}`;
    }
    case 'load':
      return `Training load ratio is ${c.value.toFixed(2)} (acute to chronic).`;
  }
}

/** The Why paragraph. With no score it returns the readiness reason instead of a made-up sentence. */
export function whyText(readiness: ReadinessResult): string {
  if (readiness.score === null) return readiness.reason;
  return readiness.components.map(sentence).join(' ');
}
