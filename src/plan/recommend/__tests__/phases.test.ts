import { trimPhases, type SessionPhase } from '../phases';

const W: SessionPhase = { part: 'warmup', durationS: 600, detail: 'warm' };
const M: SessionPhase = { part: 'main', durationS: 2700, detail: 'main' };
const C: SessionPhase = { part: 'cooldown', durationS: 300, detail: 'cool' };
const PHASES = [W, M, C];

const sum = (ps: readonly SessionPhase[]) => ps.reduce((s, p) => s + p.durationS, 0);

describe('trimPhases', () => {
  it('returns an unchanged copy when the target is the full length', () => {
    expect(trimPhases(PHASES, 3600)).toEqual(PHASES);
  });

  it('returns an unchanged copy when the target is above the full length', () => {
    expect(trimPhases(PHASES, 4000)).toEqual(PHASES);
  });

  it('trims main first when the target is just under the full length', () => {
    expect(trimPhases(PHASES, 2700)).toEqual([
      { part: 'warmup', durationS: 600, detail: 'warm' },
      { part: 'main', durationS: 1800, detail: 'main' },
      { part: 'cooldown', durationS: 300, detail: 'cool' },
    ]);
  });

  it('drops main and trims cooldown when main cannot absorb the cut', () => {
    expect(trimPhases(PHASES, 800)).toEqual([
      { part: 'warmup', durationS: 600, detail: 'warm' },
      { part: 'cooldown', durationS: 200, detail: 'cool' },
    ]);
  });

  it('keeps only warm-up when the target is shorter than warm-up', () => {
    expect(trimPhases(PHASES, 500)).toEqual([{ part: 'warmup', durationS: 500, detail: 'warm' }]);
  });

  it('returns no phases for a zero target', () => {
    expect(trimPhases(PHASES, 0)).toEqual([]);
  });

  it('always sums to the target when the target is shorter than the full length', () => {
    for (const target of [1, 299, 600, 800, 2000, 3599]) {
      expect(sum(trimPhases(PHASES, target))).toBe(target);
    }
  });

  it('never mutates the input array or its phase objects', () => {
    const input = [W, M, C].map((p) => ({ ...p }));
    const snapshot = input.map((p) => ({ ...p }));
    const out = trimPhases(input, 800);
    expect(input).toEqual(snapshot);
    expect(out).not.toBe(input);
    for (const p of out) {
      expect(input.some((q) => q === p)).toBe(false);
    }
  });
});
