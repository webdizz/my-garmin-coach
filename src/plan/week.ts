import { addDays, mondayOf, parseDay } from '@/db/repos/day';

/** Monday-first week keys for the Plan screen. UTC arithmetic, so DST never shifts a day. */

/** The seven days of the week that contains `day`, Monday first. */
export function weekDays(day: string): string[] {
  const monday = mondayOf(parseDay(day));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Previous and next week keys for the prev/next arrows. */
export function neighbourWeeks(weekStart: string): { prev: string; next: string } {
  return { prev: addDays(weekStart, -7), next: addDays(weekStart, 7) };
}

/** A readable range such as "2 – 8 Mar 2030". Built from the calendar fields, not the locale. */
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function weekRangeLabel(weekStart: string): string {
  const end = addDays(weekStart, 6);
  const [, sm, sd] = weekStart.split('-').map(Number) as [number, number, number];
  const [ey, em, ed] = end.split('-').map(Number) as [number, number, number];
  const start = `${sd}`;
  const endPart = `${ed} ${MONTHS[em - 1]} ${ey}`;
  // A 7-day span cannot stay in one month while crossing a year, so the month check is enough.
  if (sm === em) return `${start} – ${endPart}`;
  return `${start} ${MONTHS[sm - 1]} – ${endPart}`;
}
