/** The three parts of a session, always in this order. */
export type PhasePart = 'warmup' | 'main' | 'cooldown';

/** One part of a session: how long it lasts and what to do. `detail` holds the prescription. */
export interface SessionPhase {
  part: PhasePart;
  durationS: number;
  detail: string;
}

/** Order in which time is taken away when a session is clamped: main first, then cool-down, then warm-up. */
const TRIM_ORDER: readonly PhasePart[] = ['main', 'cooldown', 'warmup'];

/**
 * Fits a session's phases to `targetS` seconds. Removes time from `main`, then `cooldown`, then
 * `warmup`, and drops phases that reach 0. Keeps the original order. Returns new objects and never
 * mutates `phases`. A target at or above the total returns an unchanged copy.
 */
export function trimPhases(phases: readonly SessionPhase[], targetS: number): SessionPhase[] {
  const total = phases.reduce((s, p) => s + p.durationS, 0);
  let excess = Math.max(0, total - targetS);
  const durations = new Map<PhasePart, number>(phases.map((p) => [p.part, p.durationS]));
  for (const part of TRIM_ORDER) {
    if (excess <= 0) break;
    const current = durations.get(part);
    if (current === undefined) continue;
    const cut = Math.min(current, excess);
    durations.set(part, current - cut);
    excess -= cut;
  }
  return phases
    .map((p) => ({ ...p, durationS: durations.get(p.part) ?? p.durationS }))
    .filter((p) => p.durationS > 0);
}
