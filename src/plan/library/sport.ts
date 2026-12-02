/** Garmin `typeKey` to sport family (GC-38). Unknown non-null keys map to `other`. */
const FAMILY_BY_TYPE = new Map<string, string>([
  ['running', 'run'],
  ['trail_running', 'run'],
  ['treadmill_running', 'run'],
  ['lap_swimming', 'swim'],
  ['open_water_swimming', 'swim'],
  ['cycling', 'ride'],
  ['road_biking', 'ride'],
  ['indoor_cycling', 'ride'],
  ['strength_training', 'strength'],
  ['walking', 'walk'],
  ['hiking', 'walk'],
  ['yoga', 'mobility'],
  ['pilates', 'mobility'],
  ['breathwork', 'mobility'],
]);

/** Family for a Garmin typeKey. `null` for a missing typeKey (the activity is excluded). */
export function sportFamily(typeKey: string | null): string | null {
  if (!typeKey) return null;
  return FAMILY_BY_TYPE.get(typeKey) ?? 'other';
}

/** Families done indoors whatever the weather (GC-15). Family-level: treadmill runs count as `run`, so they are not indoor here. */
const INDOOR_FAMILIES: ReadonlySet<string> = new Set(['strength', 'mobility']);

/** Whether a family is an indoor option when the weather is bad. Swim and unknown families are neutral (false). */
export function isIndoor(family: string): boolean {
  return INDOOR_FAMILIES.has(family);
}

/** Families that need the weather to be fine. Used to demote outdoor options on wet days (GC-15). */
export function isOutdoor(family: string): boolean {
  return family === 'run' || family === 'ride' || family === 'walk' || family === 'other';
}
