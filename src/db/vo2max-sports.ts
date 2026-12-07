/** Preferred VO₂max sport key, then the generic one. Garmin's per-sport keys are not all stored. */
export const VO2_SPORTS = ['running', 'generic'] as const;

/** First preferred sport present in the rows, or null when none match. */
export function pickVo2Sport(rows: ReadonlyArray<{ sport: string | null }>): string | null {
  return VO2_SPORTS.find((s) => rows.some((r) => r.sport === s)) ?? null;
}
