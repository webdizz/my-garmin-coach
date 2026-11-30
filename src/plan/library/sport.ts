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
