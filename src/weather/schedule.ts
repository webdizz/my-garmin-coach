import 'server-only';
import { SYNC_SLOTS, type DailySlot } from '../sync/slots';

/**
 * Weather fetch times: one hour before each sync slot (GC-15), so the forecast is fresh when the
 * Plan options are read before training or at the end of the day. Derived, not hand-typed, so the
 * two schedules cannot drift apart.
 */
export const WEATHER_SLOTS: readonly DailySlot[] = SYNC_SLOTS.map(fetchSlotBefore);

/** The slot one hour before `s`. Wraps past midnight, so a 00:xx sync slot gives 23:xx. */
export function fetchSlotBefore(s: DailySlot): DailySlot {
  return { hour: (s.hour + 23) % 24, minute: s.minute };
}
