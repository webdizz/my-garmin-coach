/**
 * Next.js types a repeated query key (`?day=mon&day=tue`) as an array, so a page
 * must accept both shapes. Repeated values keep the first one, as the browser does
 * for a single-valued field.
 */
export function firstParam(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}
