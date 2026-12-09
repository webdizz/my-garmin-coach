import { INFORMATIONAL_NOTE, signals } from '../signals';
import { series } from '../testing';

// Synthetic values. Same fixture shape as signals.test.ts: 7 baseline days, then the judged days ending at ASOF.
const ASOF = '2026-05-25';

function input(opts: {
  hrv?: (number | null)[];
  rhr?: number[];
  sleepHours?: number[];
  loadRatio?: number | null;
}) {
  return {
    asOf: ASOF,
    hrv: series('2026-05-14', [...Array.from({ length: 7 }, () => 50), ...(opts.hrv ?? [])]),
    rhr: series('2026-05-14', [...Array.from({ length: 7 }, () => 54), ...(opts.rhr ?? [])]),
    sleep: series(
      '2026-05-23',
      (opts.sleepHours ?? []).map((h) => h * 3600)
    ),
    loadRatio: opts.loadRatio ?? null,
    loadEvidence: [
      { metric: 'acute_load', from: '2026-05-19', to: ASOF, value: 100, unit: 'load', n: 7 },
    ],
  };
}

describe('INFORMATIONAL_NOTE', () => {
  it('is the exact wording every signal carries', () => {
    expect(INFORMATIONAL_NOTE).toBe(
      'Informational, not medical advice. If this continues past a week or you feel unwell, see a clinician.'
    );
  });
});

describe('rhr_up signal object', () => {
  it('cites the window mean, the baseline and the day counts, with the exact note', () => {
    const s = signals(input({ rhr: [54, 54, 57, 57, 57] }));
    expect(s).toEqual([
      {
        kind: 'rhr_up',
        severity: 'watch',
        value: 57,
        baseline: 54,
        evidence: [
          { metric: 'rhr', from: '2026-05-21', to: ASOF, value: 57, unit: 'bpm', n: 5 },
          {
            metric: 'rhr_baseline',
            from: '2026-05-14',
            to: '2026-05-20',
            value: 54,
            unit: 'bpm',
            n: 7,
          },
        ],
        note: `Resting HR was at least 3 bpm above your 7-day baseline on 3 of the last 5 days. ${INFORMATIONAL_NOTE}`,
      },
    ]);
  });
});

describe('hrv_down signal object', () => {
  it('reports the latest day, the window mean and the baseline, with the exact note', () => {
    const s = signals(input({ hrv: [50, 50, 45, 45, 45], rhr: [54, 54, 54, 54, 54] }));
    expect(s).toEqual([
      {
        kind: 'hrv_down',
        severity: 'watch',
        value: 45,
        baseline: 50,
        evidence: [
          { metric: 'hrv', from: '2026-05-23', to: ASOF, value: 45, unit: 'ms', n: 3 },
          {
            metric: 'hrv_baseline',
            from: '2026-05-16',
            to: '2026-05-22',
            value: 50,
            unit: 'ms',
            n: 7,
          },
        ],
        note: `HRV was at least 10% under your 7-day baseline for 3 days in a row. ${INFORMATIONAL_NOTE}`,
      },
    ]);
  });
});

describe('combined signal object', () => {
  it('joins both evidence lists, takes the RHR value and baseline, and uses the combined note', () => {
    const s = signals(input({ hrv: [50, 50, 45, 45, 45], rhr: [54, 54, 57, 57, 57] }));
    expect(s).toHaveLength(1);
    expect(s[0]).toEqual({
      kind: 'rhr_up_hrv_down',
      severity: 'watch',
      value: 57,
      baseline: 54,
      evidence: [
        { metric: 'rhr', from: '2026-05-21', to: ASOF, value: 57, unit: 'bpm', n: 5 },
        {
          metric: 'rhr_baseline',
          from: '2026-05-14',
          to: '2026-05-20',
          value: 54,
          unit: 'bpm',
          n: 7,
        },
        { metric: 'hrv', from: '2026-05-23', to: ASOF, value: 45, unit: 'ms', n: 3 },
        {
          metric: 'hrv_baseline',
          from: '2026-05-16',
          to: '2026-05-22',
          value: 50,
          unit: 'ms',
          n: 7,
        },
      ],
      note: `Resting HR is up while HRV is down. This often reflects fatigue or poor sleep. ${INFORMATIONAL_NOTE}`,
    });
  });
});

describe('load_spike signal object', () => {
  it('reports the ratio with two decimals and the given evidence, with the exact note', () => {
    const s = signals(input({ loadRatio: 2 }));
    expect(s).toEqual([
      {
        kind: 'load_spike',
        severity: 'watch',
        value: 2,
        baseline: null,
        evidence: [
          { metric: 'acute_load', from: '2026-05-19', to: ASOF, value: 100, unit: 'load', n: 7 },
        ],
        note: `Acute load is 2.00 times your chronic load. Consider easing off. ${INFORMATIONAL_NOTE}`,
      },
    ]);
  });
});

describe('sleep_short signal object', () => {
  it('reports the 3-night mean in hours with its evidence and note', () => {
    const s = signals(input({ sleepHours: [5, 5, 5] }));
    expect(s).toEqual([
      {
        kind: 'sleep_short',
        severity: 'info',
        value: 5,
        baseline: null,
        evidence: [
          { metric: 'sleep_hours', from: '2026-05-23', to: ASOF, value: 5, unit: 'h', n: 3 },
        ],
        note: 'Average sleep over the last 3 nights was under 6 h.',
      },
    ]);
  });

  it('fires on the 3-night mean, not on any single night', () => {
    const s = signals(input({ sleepHours: [5, 6, 7] }));
    expect(s).toEqual([]);
    const low = signals(input({ sleepHours: [4, 5, 6] }));
    expect(low[0]).toMatchObject({ kind: 'sleep_short', value: 5 });
  });
});

describe('no signals on quiet data', () => {
  it('returns an empty list when nothing is elevated, low or short', () => {
    expect(
      signals(
        input({
          rhr: [54, 54, 54, 54, 54],
          hrv: [50, 50, 50, 50, 50],
          sleepHours: [8, 8, 8],
          loadRatio: 1,
        })
      )
    ).toEqual([]);
  });
});
