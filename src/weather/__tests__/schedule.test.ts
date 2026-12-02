/** @jest-environment node */
jest.mock('server-only', () => ({}));

import { nextSlotOf, previousSlotOf, SYNC_SLOTS } from '@/sync/slots';
import { WEATHER_SLOTS } from '../schedule';

const utc = (h: number, m: number) => new Date(Date.UTC(2030, 2, 10, h, m));

describe('weather schedule', () => {
  it('is one hour before each sync slot', () => {
    expect(WEATHER_SLOTS).toEqual(SYNC_SLOTS.map((s) => ({ hour: s.hour - 1, minute: s.minute })));
    expect(WEATHER_SLOTS.map((s) => `${s.hour}:${s.minute}`)).toEqual(['8:30', '17:0', '22:30']);
  });

  it('next fire is the first weather slot after now', () => {
    expect(nextSlotOf(utc(9, 0), WEATHER_SLOTS).toISOString()).toBe('2030-03-10T17:00:00.000Z');
    expect(nextSlotOf(utc(23, 0), WEATHER_SLOTS).toISOString()).toBe('2030-03-11T08:30:00.000Z');
  });

  it('previous fire is the last weather slot at or before now', () => {
    expect(previousSlotOf(utc(9, 0), WEATHER_SLOTS).toISOString()).toBe('2030-03-10T08:30:00.000Z');
  });

  it('sync slots are unchanged by the generalisation', () => {
    expect(nextSlotOf(utc(9, 0)).toISOString()).toBe('2030-03-10T09:30:00.000Z');
  });
});
