export interface DailySlot {
  hour: number;
  minute: number;
}

/** Pull slots in UTC: 09:30, 18:00 and 23:30 every day. */
export const SYNC_SLOTS: readonly DailySlot[] = [
  { hour: 9, minute: 30 },
  { hour: 18, minute: 0 },
  { hour: 23, minute: 30 },
];

function slotsOn(day: Date, slots: readonly DailySlot[]): Date[] {
  return slots.map(
    (s) =>
      new Date(
        Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), s.hour, s.minute)
      )
  );
}

function dayOffset(day: Date, n: number): Date {
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + n));
}

/** First slot strictly after `now`, for the given daily slots (default: sync). */
export function nextSlotOf(now: Date, slots: readonly DailySlot[] = SYNC_SLOTS): Date {
  for (const offset of [0, 1]) {
    const hit = slotsOn(dayOffset(now, offset), slots).find((s) => s.getTime() > now.getTime());
    if (hit) return hit;
  }
  // Stryker disable next-line StringLiteral: unreachable, two days always cover a slot
  throw new Error('unreachable: tomorrow always has a slot');
}

export function nextSlot(now: Date): Date {
  return nextSlotOf(now, SYNC_SLOTS);
}

/** Latest slot at or before `now`, for the given daily slots (default: sync). */
export function previousSlotOf(now: Date, slots: readonly DailySlot[] = SYNC_SLOTS): Date {
  for (const offset of [0, -1]) {
    const hit = slotsOn(dayOffset(now, offset), slots)
      .reverse()
      .find((s) => s.getTime() <= now.getTime());
    if (hit) return hit;
  }
  // Stryker disable next-line StringLiteral: unreachable, two days always cover a slot
  throw new Error('unreachable: yesterday always has a slot');
}

/** Latest sync slot at or before `now`. */
export function previousSlot(now: Date): Date {
  return previousSlotOf(now, SYNC_SLOTS);
}
