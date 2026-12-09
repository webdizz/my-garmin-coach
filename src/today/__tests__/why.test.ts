import type { ReadinessComponent, ReadinessResult } from '../../metrics/types';
import { whyText } from '../why';

// Synthetic values only.
const hrv: ReadinessComponent = {
  name: 'hrv',
  value: 48,
  baseline: 51,
  subScore: 80,
  weight: 0.5,
  evidence: [],
};
const rhr: ReadinessComponent = {
  name: 'rhr',
  value: 54,
  baseline: 52,
  subScore: 60,
  weight: 0.3,
  evidence: [],
};
const sleep: ReadinessComponent = {
  name: 'sleep',
  value: 7.2,
  baseline: null,
  subScore: 90,
  weight: 0.2,
  evidence: [
    { metric: 'sleep_score', from: '2030-03-10', to: '2030-03-10', value: 81, unit: 'score', n: 1 },
  ],
};

const scored = (components: ReadinessComponent[]): ReadinessResult => ({
  score: 70,
  label: 'good to train',
  components,
  reason: null,
});

describe('whyText', () => {
  it('cites the real HRV value, baseline and percent difference', () => {
    expect(whyText(scored([hrv]))).toBe('HRV 48 ms is 6% under your 7-day baseline (51 ms).');
  });

  it('cites the resting HR difference in bpm and the sleep duration', () => {
    expect(whyText(scored([rhr, sleep]))).toBe(
      'Resting HR 54 bpm is 2 bpm above your 7-day baseline (52 bpm). Sleep was 7h12. Garmin sleep score 81.'
    );
  });

  it('says so when a value sits exactly on its baseline', () => {
    const flat = { ...hrv, value: 51 };
    expect(whyText(scored([flat]))).toBe('HRV 51 ms is at your 7-day baseline (51 ms).');
  });

  it('cites the load ratio to two decimals', () => {
    const load: ReadinessComponent = {
      name: 'load',
      value: 1.2345,
      baseline: null,
      subScore: 100,
      weight: 0.1,
      evidence: [],
    };
    expect(whyText(scored([load]))).toBe('Training load ratio is 1.23 (acute to chronic).');
  });

  it('returns the reason instead of a sentence when there is no score', () => {
    const none: ReadinessResult = {
      score: null,
      label: null,
      components: [],
      reason: 'Not enough data: 1 of 4 inputs available, need 2.',
    };
    expect(whyText(none)).toBe('Not enough data: 1 of 4 inputs available, need 2.');
  });

  it('notes a missing HRV baseline without inventing one', () => {
    expect(whyText(scored([{ ...hrv, baseline: null }]))).toBe(
      'HRV 48 ms has no 7-day baseline yet.'
    );
  });

  it('spells out the exact sentence for each component kind', () => {
    expect(whyText(scored([{ ...hrv, value: 54 }]))).toBe(
      'HRV 54 ms is 6% over your 7-day baseline (51 ms).'
    );
    expect(whyText(scored([{ ...rhr, value: 50 }]))).toBe(
      'Resting HR 50 bpm is 2 bpm below your 7-day baseline (52 bpm).'
    );
    expect(whyText(scored([sleep]))).toBe('Sleep was 7h12. Garmin sleep score 81.');
    expect(whyText(scored([{ ...sleep, evidence: [] }]))).toBe('Sleep was 7h12.');
  });

  it('a resting HR within half a beat of its baseline reads as at baseline', () => {
    expect(whyText(scored([{ ...rhr, value: 52.4 }]))).toBe(
      'Resting HR 52 bpm is at your 7-day baseline (52 bpm).'
    );
  });

  it('notes a missing resting HR baseline without inventing one', () => {
    expect(whyText(scored([{ ...rhr, baseline: null }]))).toBe(
      'Resting HR 54 bpm has no 7-day baseline yet.'
    );
  });

  it('joins several components with single spaces, in order', () => {
    expect(whyText(scored([hrv, rhr]))).toBe(
      'HRV 48 ms is 6% under your 7-day baseline (51 ms). Resting HR 54 bpm is 2 bpm above your 7-day baseline (52 bpm).'
    );
  });

  it('ignores sleep evidence that is not the Garmin sleep score', () => {
    const hoursOnly: ReadinessComponent = {
      ...sleep,
      evidence: [
        {
          metric: 'sleep_hours',
          from: '2030-03-10',
          to: '2030-03-10',
          value: 7.2,
          unit: 'h',
          n: 1,
        },
      ],
    };
    expect(whyText(scored([hoursOnly]))).toBe('Sleep was 7h12.');
  });
});
