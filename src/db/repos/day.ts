const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Bad input to a typed-table repo. The message names the field only, never the value. */
export class DayInputError extends Error {}

/** Validates a local calendar day (YYYY-MM-DD) and returns it. Rejects impossible dates like 2030-02-30. */
export function parseDay(value: unknown, field = 'date'): string {
  if (typeof value !== 'string' || !DAY_RE.test(value)) {
    throw new DayInputError(`${field} must be YYYY-MM-DD`);
  }
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new DayInputError(`${field} is not a real date`);
  }
  return value;
}

/**
 * Checks each provided (non-null, non-undefined) value in `values` is a finite, non-negative number.
 * `null` means "no value" and is always allowed. Pass only numeric columns, never text or dates.
 */
export function assertNonNegative(values: Record<string, unknown>): void {
  for (const [field, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new DayInputError(`${field} must be a non-negative number`);
    }
  }
}

/** Drops keys whose value is `undefined` so a partial write leaves those columns untouched. `null` is kept. */
export function definedOnly<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}
