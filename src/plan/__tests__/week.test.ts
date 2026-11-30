import { neighbourWeeks, weekDays, weekRangeLabel } from '../week';

describe('plan week math', () => {
  it('lists a Sunday in the week that starts the Monday before it', () => {
    const days = weekDays('2030-03-10'); // Sunday
    expect(days[0]).toBe('2030-03-04');
    expect(days[6]).toBe('2030-03-10');
    expect(days).toHaveLength(7);
  });

  it('keeps Monday at the start of its own week', () => {
    expect(weekDays('2030-03-04')[0]).toBe('2030-03-04');
  });

  it('crosses the DST boundary without shifting a day', () => {
    // Europe DST starts 31 Mar 2030; UTC arithmetic keeps the seven days intact.
    const days = weekDays('2030-03-31');
    expect(days).toEqual([
      '2030-03-25',
      '2030-03-26',
      '2030-03-27',
      '2030-03-28',
      '2030-03-29',
      '2030-03-30',
      '2030-03-31',
    ]);
  });

  it('returns neighbouring week keys seven days away', () => {
    expect(neighbourWeeks('2030-03-04')).toEqual({ prev: '2030-02-25', next: '2030-03-11' });
  });

  it('labels a week within one month and across two', () => {
    expect(weekRangeLabel('2030-03-04')).toBe('4 – 10 Mar 2030');
    expect(weekRangeLabel('2030-03-25')).toBe('25 – 31 Mar 2030');
    expect(weekRangeLabel('2030-02-25')).toBe('25 Feb – 3 Mar 2030');
    expect(weekRangeLabel('2030-12-30')).toBe('30 Dec – 5 Jan 2031');
  });
});
