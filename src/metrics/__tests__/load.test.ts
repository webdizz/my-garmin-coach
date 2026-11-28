import { loadBand, trainingLoad } from '../load';
import type { ActivityLoad } from '../types';

const ASOF = '2026-05-21';

/** One activity per day for `days` days ending at ASOF, with the given load. */
function daily(days: number, load: number | null): ActivityLoad[] {
  const out: ActivityLoad[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(2026, 4, 21 - i)).toISOString().slice(0, 10);
    out.push({ date: d, load });
  }
  return out;
}

describe('loadBand thresholds', () => {
  it.each([
    [0.79, 'low'],
    [0.8, 'optimal'],
    [1.3, 'optimal'],
    [1.31, 'high'],
    [1.5, 'high'],
    [1.51, 'very_high'],
  ])('ratio %s is %s', (ratio, band) => {
    expect(loadBand(ratio)).toBe(band);
  });
});

describe('trainingLoad', () => {
  it('computes acute over 7 days and chronic as 28-day total / 4 with full history', () => {
    // 28 days of load 10 -> chronic 280/4 = 70; last 7 days load 10 each -> acute 70; ratio 1
    const r = trainingLoad(daily(28, 10), ASOF);
    expect(r.acute).toBe(70);
    expect(r.chronic).toBe(70);
    expect(r.ratio).toBe(1);
    expect(r.band).toBe('optimal');
  });

  it('returns a null ratio with fewer than 14 days of history', () => {
    const r = trainingLoad(daily(13, 10), ASOF);
    expect(r.ratio).toBeNull();
    expect(r.band).toBeNull();
  });

  it('accepts exactly 14 days of history', () => {
    expect(trainingLoad(daily(14, 10), ASOF).ratio).not.toBeNull();
  });

  it('does not fake a spike for a 14-day history at steady load', () => {
    // 14 days of load 10: chronic scales to 140 / (14/7) = 70, acute 70, ratio 1
    const r = trainingLoad(daily(14, 10), ASOF);
    expect(r.chronic).toBe(70);
    expect(r.ratio).toBe(1);
    expect(r.band).toBe('optimal');
  });

  it('does not fake a spike for a 21-day history at steady load', () => {
    // 21 days of load 10: chronic 210 / (21/7) = 70, ratio 1
    const r = trainingLoad(daily(21, 10), ASOF);
    expect(r.chronic).toBe(70);
    expect(r.ratio).toBe(1);
    expect(r.band).toBe('optimal');
  });

  it('returns a null ratio when chronic load is zero', () => {
    const r = trainingLoad(daily(20, 0), ASOF);
    expect(r.chronic).toBe(0);
    expect(r.ratio).toBeNull();
  });

  it('counts null loads as missing, not zero', () => {
    const acts = [...daily(20, 10), { date: '2026-05-20', load: null }];
    const r = trainingLoad(acts, ASOF);
    expect(r.missingLoad).toBe(1);
    expect(r.acute).toBe(70);
  });

  it('ignores activities outside the 28-day window, including for history length', () => {
    const old = { date: '2026-03-01', load: 500 };
    const r = trainingLoad([...daily(20, 10), old], ASOF);
    // history is 20 in-window days: 200 / (20/7) = 70
    expect(r.chronic).toBe(70);
    expect(r.evidence[1].n).toBe(20);
  });

  it('a load spike past 1.5 is very_high', () => {
    const acts: ActivityLoad[] = [...daily(21, 10).slice(7), ...daily(7, 60).map((a) => a)];
    const r = trainingLoad(acts, ASOF);
    expect(r.band).toBe('very_high');
  });

  it('cites acute and chronic in evidence', () => {
    const r = trainingLoad(daily(28, 10), ASOF);
    expect(r.evidence.map((e) => e.metric)).toEqual(['acute_load', 'chronic_load']);
    expect(r.evidence[0].value).toBe(70);
  });
});
