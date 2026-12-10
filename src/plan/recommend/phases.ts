/** The three parts of a session, always in this order. */
export type PhasePart = 'warmup' | 'main' | 'cooldown';

/** One part of a session: how long it lasts and what to do. `detail` holds the prescription. */
export interface SessionPhase {
  part: PhasePart;
  durationS: number;
  detail: string;
}
