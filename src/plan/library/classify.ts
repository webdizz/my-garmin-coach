/**
 * Pure classifiers for the workout library (GC-38). No database or network access.
 * Thresholds live in `CLASSIFY_CONFIG`; tests pin the documented values.
 */

export const CLASSIFY_CONFIG = {
  /** Zone share (Z4+Z5 / Z3+) that makes a session hard / moderate. */
  zones: { hardShare: 0.2, moderateShare: 0.3 },
  /** Training effect thresholds, used only when zones are unavailable. */
  te: { hardAnaerobic: 2.0, hardAerobic: 4.0, moderateAerobic: 3.0 },
  /** Duration bucket edges in minutes: short < 30, long > 75. */
  bucketMinutes: { shortBelow: 30, longAbove: 75 },
} as const;

export type Intensity = 'easy' | 'moderate' | 'hard';
export type DurationBucket = 'short' | 'medium' | 'long';

interface ZoneSeconds {
  z1: number | null;
  z2: number | null;
  z3: number | null;
  z4: number | null;
  z5: number | null;
}

export interface EffectInput {
  zones: ZoneSeconds;
  teAerobic: number | null;
  teAnaerobic: number | null;
}

function zoneTotal(z: ZoneSeconds): number {
  return (z.z1 ?? 0) + (z.z2 ?? 0) + (z.z3 ?? 0) + (z.z4 ?? 0) + (z.z5 ?? 0);
}

/**
 * Intensity from HR zones first, training effect second. `null` when neither source has data.
 * Zones count only when the total time in zones is positive, so an all-null zone set falls through.
 */
export function classifyIntensity(input: EffectInput): Intensity | null {
  const total = zoneTotal(input.zones);
  if (total > 0) {
    const z3Plus = (input.zones.z3 ?? 0) + (input.zones.z4 ?? 0) + (input.zones.z5 ?? 0);
    const hard4Plus = (input.zones.z4 ?? 0) + (input.zones.z5 ?? 0);
    if (hard4Plus / total >= CLASSIFY_CONFIG.zones.hardShare) return 'hard';
    if (z3Plus / total >= CLASSIFY_CONFIG.zones.moderateShare) return 'moderate';
    return 'easy';
  }
  const { teAerobic, teAnaerobic } = input;
  if (teAerobic === null && teAnaerobic === null) return null;
  const te = CLASSIFY_CONFIG.te;
  if (
    (teAnaerobic !== null && teAnaerobic >= te.hardAnaerobic) ||
    (teAerobic !== null && teAerobic >= te.hardAerobic)
  ) {
    return 'hard';
  }
  if (teAerobic !== null && teAerobic >= te.moderateAerobic) return 'moderate';
  return 'easy';
}

/** Duration bucket from seconds. Boundaries: exactly 30 min is medium, exactly 75 min is medium. */
export function durationBucket(seconds: number): DurationBucket {
  const minutes = seconds / 60;
  if (minutes < CLASSIFY_CONFIG.bucketMinutes.shortBelow) return 'short';
  if (minutes > CLASSIFY_CONFIG.bucketMinutes.longAbove) return 'long';
  return 'medium';
}
