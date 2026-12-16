import type { Db } from '../db/client';
import { activityRepo } from '../db/repos/activity';
import {
  dailyMetricRepo,
  fitnessAgeRepo,
  sleepNightRepo,
  vo2maxRepo,
} from '../db/repos/daily-metrics';
import { DayInputError, parseDay } from '../db/repos/day';
import { rawJsonRepo } from '../db/repos/raw-json';
import {
  parseActivity,
  parseBodyBattery,
  parseDailySummary,
  parseFitnessAge,
  parseHrv,
  parseMorningWeight,
  parseOvernightBattery,
  parseRestingHr,
  parseSleep,
  parseStress,
  parseVo2Max,
} from './parse';

const SOURCE = 'garmin';

/** Counts from one `projectDays` call. Counts only, never payloads. */
export interface ProjectResult {
  /** Typed rows written. */
  written: number;
  /** Activities without a usable id. */
  skipped: number;
  /** Days where a payload held a value the repos reject. The other days are still projected. */
  failedDays: number;
}

type Getter = (kind: string, day: string) => Promise<unknown>;
type Counter = { written: number; skipped: number };

/** The day-level columns (HRV, resting HR, body battery, stress, steps) merged into one patch. */
async function dailyPatch(get: Getter, day: string) {
  const hrv = parseHrv(await get('hrv', day));
  const rhr = parseRestingHr(await get('resting_hr', day));
  const battery = parseBodyBattery(await get('body_battery', day));
  const stress = parseStress(await get('stress', day));
  const steps = parseDailySummary(await get('daily_summary', day));
  const morningWeightG = parseMorningWeight(await get('weight', day));
  const patch = {
    ...(hrv ?? {}),
    ...(rhr !== null ? { restingHr: rhr } : {}),
    ...(battery ?? {}),
    ...(stress !== null ? { stressOverall: stress } : {}),
    ...(steps !== null ? { steps } : {}),
    ...(morningWeightG !== null ? { morningWeightG } : {}),
  };
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Writes one day's typed rows. Throws `DayInputError` when a value is one the repos reject. */
async function projectOneDay(db: Db, get: Getter, day: string, counts: Counter): Promise<void> {
  const sleepRaw = await get('sleep', day);
  const sleepPatch = parseSleep(sleepRaw);
  if (sleepPatch) {
    const prevDay = new Date(Date.parse(`${parseDay(day)}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const overnight = parseOvernightBattery(
      sleepRaw,
      await get('body_battery', day),
      await get('body_battery', prevDay)
    );
    await sleepNightRepo(db).upsert(day, { ...sleepPatch, ...(overnight ?? {}) });
    counts.written++;
  }

  const dayPatch = await dailyPatch(get, day);
  if (dayPatch) {
    await dailyMetricRepo(db).upsert(day, dayPatch);
    counts.written++;
  }

  const v = parseVo2Max(await get('vo2max', day));
  if (v) {
    await vo2maxRepo(db).upsert(day, v);
    counts.written++;
  }

  const payload = await get('activities', day);
  if (!Array.isArray(payload)) return;
  const activities = activityRepo(db);
  for (const item of payload) {
    const parsed = parseActivity(item);
    if (!parsed) {
      counts.skipped++;
      continue;
    }
    await activities.upsert(parsed.garminId, parsed.values);
    counts.written++;
  }
}

/**
 * Rebuilds typed rows (GC-29) from the raw landing zone for the given days. Idempotent: each
 * repo merges by day or activity id, so re-running is safe. Raw rows stay untouched.
 *
 * A bad value (`DayInputError`) costs only its own day, which is counted in `failedDays`. Any
 * other error (for example a database failure) is rethrown: it is an infrastructure problem.
 */
export async function projectDays(db: Db, days: readonly string[]): Promise<ProjectResult> {
  const raw = rawJsonRepo(db);
  const get = async (kind: string, day: string) =>
    (await raw.get({ source: SOURCE, kind, date: day }))?.payload;
  const result: ProjectResult = { written: 0, skipped: 0, failedDays: 0 };

  for (const day of new Set(days)) {
    try {
      await projectOneDay(db, get, day, result);
    } catch (err) {
      if (!(err instanceof DayInputError)) throw err;
      result.failedDays++;
    }
  }
  return result;
}

/** Fitness age is stored once per run under the run's last day (latestOnly kind). */
export async function projectFitnessAge(db: Db, day: string): Promise<boolean> {
  const row = await rawJsonRepo(db).get({ source: SOURCE, kind: 'fitness_age', date: day });
  const patch = parseFitnessAge(row?.payload);
  if (!patch) return false;
  await fitnessAgeRepo(db).upsert(day, patch);
  return true;
}

/** Inclusive list of local days from `from` to `to`, oldest first. Rejects a reversed range. */
export function dayRange(from: string, to: string): string[] {
  const start = Date.parse(`${parseDay(from, 'from')}T00:00:00Z`);
  const end = Date.parse(`${parseDay(to, 'to')}T00:00:00Z`);
  if (end < start) throw new DayInputError('to is before from');
  const days: string[] = [];
  for (let t = start; t <= end; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Projects every day in `[from, to]`. Used by `npm run project` to repair or backfill typed rows. */
export async function projectRange(db: Db, from: string, to: string): Promise<ProjectResult> {
  return projectDays(db, dayRange(from, to));
}
