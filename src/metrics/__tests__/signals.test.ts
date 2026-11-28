import { SIGNAL_CONFIG, signals } from '../signals';
import { series } from '../testing';

const ASOF = '2026-05-25';
/** Days 14..20 are the 7-day baseline (50 HRV, 54 RHR). Days 21..25 are the 5 judged days ending at asOf. */
const pad = (a: number[], fill: number): number[] => [
  ...Array.from({ length: 5 - a.length }, () => fill),
  ...a,
];

function run(opts: {
  hrv?: number[];
  rhr?: number[];
  sleepHours?: number[];
  loadRatio?: number | null;
}) {
  const hrvVals = [...Array.from({ length: 7 }, () => 50), ...pad(opts.hrv ?? [], 50)];
  const rhrVals = [...Array.from({ length: 7 }, () => 54), ...pad(opts.rhr ?? [], 54)];
  const sleepVals = (opts.sleepHours ?? [7.5]).map((h) => h * 3600);
  return signals({
    asOf: ASOF,
    hrv: series('2026-05-14', hrvVals),
    rhr: series('2026-05-14', rhrVals),
    sleep: series('2026-05-23', sleepVals),
    loadRatio: opts.loadRatio ?? null,
    loadEvidence: [
      { metric: 'acute_load', from: '2026-05-19', to: ASOF, value: 100, unit: 'load', n: 7 },
    ],
  });
}

const kinds = (s: { kind: string }[]) => s.map((x) => x.kind);

describe('rhr_up', () => {
  it('fires at exactly the bpm threshold on 3 of the last 5 days', () => {
    // last 5 days = 21 (asOf) and prior 4; put +3 on the last 3 days of the 5-day window
    const rhr = [54, 57, 57, 57];
    const s = run({ rhr: [...rhr] });
    expect(kinds(s)).toContain('rhr_up');
  });

  it('does not fire at 2 elevated days', () => {
    expect(kinds(run({ rhr: [57, 57, 54] }))).not.toContain('rhr_up');
  });

  it('does not fire when elevation is just under the threshold', () => {
    const s = run({ rhr: [56.9, 56.9, 56.9] });
    expect(kinds(s)).not.toContain('rhr_up');
  });
});

describe('hrv_down', () => {
  it('fires when 3 consecutive days are at least 10% under baseline', () => {
    const s = run({ hrv: [45, 45, 45] });
    expect(kinds(s)).toContain('hrv_down');
  });

  it('does not fire at 9% under for 3 days', () => {
    expect(kinds(run({ hrv: [45.5, 45.5, 45.5] }))).not.toContain('hrv_down');
  });

  it('does not fire when only 2 of the window days are low', () => {
    expect(kinds(run({ hrv: [50, 45, 45] }))).not.toContain('hrv_down');
  });

  it('does not fire when a judged day is missing, even if the rest are low', () => {
    // Judged window is 23..25 May; 24 May is missing, so only 2 points remain.
    const hrv = [...Array.from({ length: 9 }, () => 50), 45, null, 45];
    const s = signals({
      asOf: ASOF,
      hrv: series('2026-05-14', hrv),
      rhr: series(
        '2026-05-14',
        Array.from({ length: 12 }, () => 54)
      ),
      sleep: [],
      loadRatio: null,
      loadEvidence: [],
    });
    expect(kinds(s)).not.toContain('hrv_down');
  });

  it('does not fire without a 7-day baseline before the judged window', () => {
    const s = signals({
      asOf: ASOF,
      hrv: series('2026-05-23', [45, 45, 45]),
      rhr: series(
        '2026-05-14',
        Array.from({ length: 12 }, () => 54)
      ),
      sleep: [],
      loadRatio: null,
      loadEvidence: [],
    });
    expect(kinds(s)).not.toContain('hrv_down');
  });
});

describe('combined signal', () => {
  it('replaces the two single signals with rhr_up_hrv_down when both fire', () => {
    const s = run({ hrv: [45, 45, 45], rhr: [57, 57, 57] });
    expect(kinds(s)).toEqual(['rhr_up_hrv_down']);
    expect(s[0].severity).toBe('watch');
    expect(s[0].note).toMatch(/Informational, not medical advice/);
    expect(s[0].note).toMatch(/see a clinician/);
  });

  it('keeps single signals when only one fires', () => {
    expect(kinds(run({ hrv: [45, 45, 45] }))).toEqual(['hrv_down']);
  });
});

describe('load_spike', () => {
  it('fires only above the threshold', () => {
    expect(kinds(run({ loadRatio: SIGNAL_CONFIG.loadSpikeRatio }))).not.toContain('load_spike');
    expect(kinds(run({ loadRatio: 1.51 }))).toContain('load_spike');
  });

  it('does not fire without a ratio', () => {
    expect(kinds(run({ loadRatio: null }))).not.toContain('load_spike');
  });
});

describe('sleep_short', () => {
  it('fires for a 3-night average under 6 h and not at exactly 6 h', () => {
    expect(kinds(run({ sleepHours: [5.9, 5.9, 5.9] }))).toContain('sleep_short');
    expect(kinds(run({ sleepHours: [6, 6, 6] }))).not.toContain('sleep_short');
  });

  it('needs 3 nights of data', () => {
    expect(kinds(run({ sleepHours: [5, 5] }))).not.toContain('sleep_short');
  });
});

describe('evidence', () => {
  it('every signal cites at least one number', () => {
    const s = run({ hrv: [45, 45, 45], rhr: [57, 57, 57], loadRatio: 2, sleepHours: [5, 5, 5] });
    for (const sig of s) expect(sig.evidence.length).toBeGreaterThan(0);
  });
});
