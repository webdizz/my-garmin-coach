import { SLEEP_PAYLOAD_GC59 } from '../sleep-payload-gc59';

const MINUTE_MS = 60_000;
const AWAKE_MS = 15 * MINUTE_MS;

describe('SLEEP_PAYLOAD_GC59 shape', () => {
  it('calendarDate is the wake date (UTC date of sleepEndTimestampLocal)', () => {
    const wakeDate = new Date(SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal).toISOString().slice(0, 10);
    expect(SLEEP_PAYLOAD_GC59.calendarDate).toBe(wakeDate);
    expect(SLEEP_PAYLOAD_GC59.calendarDate).toBe('2030-03-10');
  });

  it('local timestamps read as 23:40 bedtime and 06:55 wake', () => {
    const start = new Date(SLEEP_PAYLOAD_GC59.sleepStartTimestampLocal).toISOString();
    const end = new Date(SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal).toISOString();
    expect(start.slice(11, 16)).toBe('23:40');
    expect(end.slice(11, 16)).toBe('06:55');
  });

  it('span minus sleepTimeSeconds is exactly 15 minutes awake', () => {
    const span =
      SLEEP_PAYLOAD_GC59.sleepEndTimestampLocal - SLEEP_PAYLOAD_GC59.sleepStartTimestampLocal;
    expect(span - SLEEP_PAYLOAD_GC59.sleepTimeSeconds * 1000).toBe(AWAKE_MS);
  });
});
