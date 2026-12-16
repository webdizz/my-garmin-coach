/**
 * Pure mappers from stored Garmin payloads (raw_json) to typed-table columns (GC-29).
 * No database or network access. A field that is missing, `--`, or the wrong type becomes `null`,
 * never 0. Units: Garmin durations are seconds, distance is metres, weight is grams (not used here).
 */

type Obj = Record<string, unknown>;

function asObject(value: unknown): Obj | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Obj)
    : null;
}

/** A finite number, or null for anything else (`--`, null, strings, NaN). */
export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export interface SleepPatch {
  sleepSeconds: number | null;
  napSeconds: number | null;
  deepSeconds: number | null;
  lightSeconds: number | null;
  remSeconds: number | null;
  awakeSeconds: number | null;
  score: number | null;
  alignmentStatus: string | null;
  sleepStartLocalMs: number | null;
  sleepEndLocalMs: number | null;
}

/** Largest value a JS Date can hold (ECMA-262). Anything above is not a timestamp. */
const MAX_EPOCH_MS = 8.64e15;

/** A non-negative epoch-ms timestamp within the JS Date range, or null. Never throws. */
function epochMs(value: unknown): number | null {
  const v = num(value);
  return v !== null && v >= 0 && v <= MAX_EPOCH_MS ? v : null;
}

export function parseSleep(payload: unknown): SleepPatch | null {
  const p = asObject(payload);
  if (!p) return null;
  const scores = asObject(p.sleepScores);
  const overall = asObject(scores?.overall);
  return {
    sleepSeconds: num(p.sleepTimeSeconds),
    napSeconds: num(p.napTimeSeconds),
    deepSeconds: num(p.deepSleepSeconds),
    lightSeconds: num(p.lightSleepSeconds),
    remSeconds: num(p.remSleepSeconds),
    awakeSeconds: num(p.awakeSleepSeconds),
    score: num(overall?.value),
    alignmentStatus: str(asObject(p.sleepAlignment)?.status),
    sleepStartLocalMs: epochMs(p.sleepStartTimestampLocal),
    sleepEndLocalMs: epochMs(p.sleepEndTimestampLocal),
  };
}

export function parseHrv(
  payload: unknown
): { hrvLastNight: number | null; hrvWeeklyAvg: number | null } | null {
  const p = asObject(payload);
  const summary = asObject(p?.hrvSummary) ?? p;
  if (!summary) return null;
  return {
    hrvLastNight: num(summary.lastNightAvg),
    hrvWeeklyAvg: num(summary.weeklyAvg),
  };
}

export function parseRestingHr(payload: unknown): number | null {
  return num(asObject(payload)?.restingHeartRate);
}

/** Morning weigh-ins are read in London local time (GC-47: Garmin's morning source). */
const MORNING_WEIGHT_ZONE = 'Europe/London';
/** A reading counts as morning when its London hour is strictly below this. */
const MORNING_WEIGHT_BEFORE_HOUR = 12;

const londonHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: MORNING_WEIGHT_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/** A usable reading: finite positive grams at an epoch-ms time a JS Date can represent, else null. */
function weighReading(item: unknown): { at: number; grams: number } | null {
  const r = asObject(item);
  const at = num(r?.timestampGMT);
  const grams = num(r?.weight);
  if (at === null || grams === null || grams <= 0) return null;
  return Number.isFinite(new Date(at).getTime()) ? { at, grams } : null;
}

function isBeforeMorningCutoff(at: number): boolean {
  return Number(londonHour.format(new Date(at))) < MORNING_WEIGHT_BEFORE_HOUR;
}

/**
 * Grams of the earliest reading in one day whose London hour is before noon, or null.
 * Garmin weight is grams; `timestampGMT` is epoch milliseconds.
 */
export function parseMorningWeight(payload: unknown): number | null {
  const readings = asObject(payload)?.allWeightMetrics;
  if (!Array.isArray(readings)) return null;
  const morning = readings
    .map(weighReading)
    .filter((r): r is { at: number; grams: number } => r !== null && isBeforeMorningCutoff(r.at));
  if (morning.length === 0) return null;
  return morning.reduce((a, b) => (b.at < a.at ? b : a)).grams;
}

export function parseDailySummary(payload: unknown): number | null {
  return num(asObject(payload)?.totalSteps);
}

export function parseBodyBattery(
  payload: unknown
): { bodyBatteryCharged: number | null; bodyBatteryDrained: number | null } | null {
  const p = asObject(payload);
  if (!p) return null;
  return {
    bodyBatteryCharged: num(p.charged),
    bodyBatteryDrained: num(p.drained),
  };
}

/** A body battery reading must be within this many ms of the sleep boundary to count (GC-60). */
export const BATTERY_MATCH_WINDOW_MS = 5_400_000;

function batteryReadings(payload: unknown): Array<[number, number]> {
  const arr = asObject(payload)?.bodyBatteryValuesArray;
  if (!Array.isArray(arr)) return [];
  const out: Array<[number, number]> = [];
  for (const e of arr) {
    if (!Array.isArray(e)) continue;
    const t: unknown = e[0];
    const level: unknown = e[1];
    if (
      typeof t === 'number' &&
      Number.isFinite(t) &&
      typeof level === 'number' &&
      Number.isFinite(level) &&
      level >= 0 &&
      level <= 100
    ) {
      out.push([t, level]);
    }
  }
  return out;
}

function nearestLevel(readings: Array<[number, number]>, target: number): number | null {
  let best: [number, number] | null = null;
  let bestDist = Infinity;
  for (const r of readings) {
    const d = Math.abs(r[0] - target);
    if (d > BATTERY_MATCH_WINDOW_MS) continue;
    if (d < bestDist || (d === bestDist && best !== null && r[0] < best[0])) {
      best = r;
      bestDist = d;
    }
  }
  return best ? best[1] : null;
}

/**
 * Body battery level at sleep start and wake (GC-60), from the `[epochMs, level]` series.
 * Sleep start searches the previous and current day; wake searches the current day only.
 * Null when the sleep payload lacks numeric GMT start and end timestamps.
 */
export function parseOvernightBattery(
  sleep: unknown,
  batteryToday: unknown,
  batteryPrev: unknown
): { bodyBatteryAtSleep: number | null; bodyBatteryAtWake: number | null } | null {
  const p = asObject(sleep);
  const start = p?.sleepStartTimestampGMT;
  const end = p?.sleepEndTimestampGMT;
  if (typeof start !== 'number' || !Number.isFinite(start)) return null;
  if (typeof end !== 'number' || !Number.isFinite(end)) return null;
  const today = batteryReadings(batteryToday);
  return {
    bodyBatteryAtSleep: nearestLevel([...batteryReadings(batteryPrev), ...today], start),
    bodyBatteryAtWake: nearestLevel(today, end),
  };
}

/** Garmin may use negative values (-1, -2) as "no data" for stress. Those become null, not an error. */
export function parseStress(payload: unknown): number | null {
  const level = num(asObject(asObject(payload)?.values)?.overallStressLevel);
  return level !== null && level >= 0 ? level : null;
}

export function parseVo2Max(
  payload: unknown
): { vo2Max: number | null; sport: string | null } | null {
  const generic = asObject(asObject(payload)?.generic);
  if (!generic) return null;
  return {
    vo2Max: num(generic.vo2MaxPreciseValue) ?? num(generic.vo2MaxValue),
    sport: str(generic.sport),
  };
}

export function parseFitnessAge(payload: unknown): {
  chronologicalAge: number | null;
  fitnessAge: number | null;
  achievableFitnessAge: number | null;
  previousFitnessAge: number | null;
} | null {
  const p = asObject(payload);
  if (!p) return null;
  return {
    chronologicalAge: num(p.chronologicalAge),
    fitnessAge: num(p.fitnessAge),
    achievableFitnessAge: num(p.achievableFitnessAge),
    previousFitnessAge: num(p.previousFitnessAge),
  };
}

export interface ActivityPatch {
  date: string | null;
  startTime: string | null;
  typeKey: string | null;
  durationS: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  teAerobic: number | null;
  teAnaerobic: number | null;
  teLabel: string | null;
  trainingLoad: number | null;
  avgRunCadence: number | null;
  hrZone1S: number | null;
  hrZone2S: number | null;
  hrZone3S: number | null;
  hrZone4S: number | null;
  hrZone5S: number | null;
}

/**
 * One activity. Payloads vary by sport, so every field is optional. Zones are five explicit
 * accesses on purpose: a computed key such as `hrTimeInZone_${i}` trips security/detect-object-injection.
 */
export function parseActivity(
  payload: unknown
): { garminId: string; values: ActivityPatch } | null {
  const a = asObject(payload);
  const id = a?.activityId;
  if (!a || (typeof id !== 'number' && typeof id !== 'string')) return null;
  const type = asObject(a.activityType);
  const startLocal = str(a.startTimeLocal);
  return {
    garminId: String(id),
    values: {
      date: startLocal ? startLocal.slice(0, 10) : null,
      startTime: startLocal,
      typeKey: str(type?.typeKey),
      durationS: num(a.duration),
      distanceM: num(a.distance),
      avgHr: num(a.averageHR),
      maxHr: num(a.maxHR),
      teAerobic: num(a.aerobicTrainingEffect),
      teAnaerobic: num(a.anaerobicTrainingEffect),
      teLabel: str(a.trainingEffectLabel),
      trainingLoad: num(a.activityTrainingLoad),
      avgRunCadence: num(a.averageRunningCadenceInStepsPerMinute),
      hrZone1S: num(a.hrTimeInZone_1),
      hrZone2S: num(a.hrTimeInZone_2),
      hrZone3S: num(a.hrTimeInZone_3),
      hrZone4S: num(a.hrTimeInZone_4),
      hrZone5S: num(a.hrTimeInZone_5),
    },
  };
}
