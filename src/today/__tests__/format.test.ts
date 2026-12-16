import {
  deltaTone,
  formatBpm,
  formatClock,
  formatDelta,
  formatHoursMinutes,
  formatMs,
  formatPercent,
  minutesFromNoon,
} from '../format';

describe('today formatters', () => {
  it('rounds milliseconds and bpm, and shows a dash when there is no value', () => {
    expect(formatMs(48.4)).toBe('48 ms');
    expect(formatMs(null)).toBe('—');
    expect(formatBpm(53.6)).toBe('54 bpm');
    expect(formatBpm(null)).toBe('—');
  });

  it('formats seconds as hours and two-digit minutes', () => {
    expect(formatHoursMinutes(25920)).toBe('7h12');
    expect(formatHoursMinutes(7 * 3600 + 29 * 60)).toBe('7h29');
    expect(formatHoursMinutes(0)).toBe('0h00');
    expect(formatHoursMinutes(null)).toBe('—');
  });

  it('formats percent as an unsigned whole number', () => {
    expect(formatPercent(-5.9)).toBe('6%');
    expect(formatPercent(3.2)).toBe('3%');
  });

  it('shows direction and suffix, and reads a zero change as no change', () => {
    expect(formatDelta(-3, 'vs baseline', 'ms')).toBe('▼ 3 ms vs baseline');
    expect(formatDelta(1, 'in 30 d')).toBe('▲ 1 in 30 d');
    expect(formatDelta(0.2, 'vs baseline')).toBe('no change vs baseline');
    expect(formatDelta(null, 'vs baseline')).toBe('');
  });

  it('formats a UTC instant as HH:MM, and a dash when there is no value', () => {
    expect(formatClock(Date.UTC(2030, 2, 10, 23, 40))).toBe('23:40');
    expect(formatClock(null)).toBe('—');
  });

  it('counts minutes of the clock from noon, wrapping past midnight', () => {
    expect(minutesFromNoon(Date.UTC(2030, 2, 10, 12, 0))).toBe(0);
    expect(minutesFromNoon(Date.UTC(2030, 2, 10, 23, 40))).toBe(700);
    expect(minutesFromNoon(Date.UTC(2030, 2, 10, 0, 20))).toBe(740);
    expect(minutesFromNoon(Date.UTC(2030, 2, 10, 0, 0))).toBe(720);
    expect(minutesFromNoon(Date.UTC(2030, 2, 9, 23, 59))).toBe(719);
  });

  it('colours a change by whether it is good for that metric', () => {
    expect(deltaTone(-3, true)).toBe('warn');
    expect(deltaTone(-3, false)).toBe('ok');
    expect(deltaTone(2, false)).toBe('warn');
    expect(deltaTone(0.2, true)).toBe('neutral');
    expect(deltaTone(null, true)).toBe('neutral');
  });
});
