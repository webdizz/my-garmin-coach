import { classifyIntensity, type EffectInput } from '../classify';

// Synthetic zone splits in seconds. Totals are picked so the shares are exact.
function zones(z1: number, z2: number, z3: number, z4: number, z5: number): EffectInput {
  return {
    zones: { z1, z2, z3, z4, z5 },
    teAerobic: null,
    teAnaerobic: null,
  };
}

describe('classifyIntensity zone totals', () => {
  it('counts Z5 time toward the total: an all-Z5 session is hard', () => {
    expect(classifyIntensity(zones(0, 0, 0, 0, 100))).toBe('hard');
  });

  it('adds every zone to the total before taking shares', () => {
    // Total 1000 with Z3 at 200 gives a 20% Z3+ share, below the 30% moderate line.
    expect(classifyIntensity(zones(400, 400, 200, 0, 0))).toBe('easy');
  });
});

describe('classifyIntensity zone shares', () => {
  it('treats exactly 20% Z4+Z5 as hard', () => {
    expect(classifyIntensity(zones(800, 0, 0, 200, 0))).toBe('hard');
  });

  it('treats 19.9% Z4+Z5 as not hard', () => {
    expect(classifyIntensity(zones(801, 0, 0, 199, 0))).toBe('easy');
  });

  it('sums Z4 and Z5 for the hard share', () => {
    // Only Z5 counts here: 200 of 1000 is 20%, which is hard.
    expect(classifyIntensity(zones(800, 0, 0, 0, 200))).toBe('hard');
  });

  it('treats exactly 30% Z3+ as moderate when Z4+Z5 is below 20%', () => {
    expect(classifyIntensity(zones(700, 0, 300, 0, 0))).toBe('moderate');
  });

  it('treats 29.9% Z3+ as easy', () => {
    expect(classifyIntensity(zones(701, 0, 299, 0, 0))).toBe('easy');
  });

  it('sums Z3, Z4 and Z5 for the moderate share', () => {
    // Z3 + Z4 + Z5 is 450 of 1000 (45%). Subtracting Z5 would give 25%, which is easy.
    expect(classifyIntensity(zones(550, 0, 350, 0, 100))).toBe('moderate');
  });

  it('keeps Z4 in the Z3+ share and in the hard share', () => {
    expect(classifyIntensity(zones(700, 0, 0, 300, 0))).toBe('hard');
    expect(classifyIntensity(zones(650, 0, 0, 150, 200))).toBe('hard');
  });
});

describe('classifyIntensity training-effect fallback', () => {
  it('ignores zones when their total is zero and uses TE', () => {
    expect(
      classifyIntensity({
        zones: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
        teAerobic: 4.0,
        teAnaerobic: null,
      }),
    ).toBe('hard');
  });
});
