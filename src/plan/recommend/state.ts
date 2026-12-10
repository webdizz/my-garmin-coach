import 'server-only';
import type { Db } from '../../db/client';
import { activityRepo } from '../../db/repos/activity';
import { youProfileRepo } from '../../db/repos/you-profile';
import { computeMetrics } from '../../metrics';
import { loadMetricInputs } from '../../metrics/load-inputs';
import { addDays } from '../../metrics/dates';
import { localDay, localDayIn } from '../../you/state';
import { settingsRepo } from '../../db/repos/settings';
import { DEFAULT_WEATHER_LIMITS } from '../../db/repos/plan-rules';
import { weatherDayRepo } from '../../db/repos/weather-day';
import { classifyIntensity } from '../library/classify';
import { buildLibrary, intensityOfRow, type Template } from '../library/library';
import { sportFamily } from '../library/sport';
import { ceilingFor, type Ceiling, type LastNightSleep, type RecentSession } from './ceiling';
import { EXPLORE_CATALOG, pickExplore, type RecentFact } from './explore';
import { todayOptions, weatherPlan, type TodayOption } from './options';
import type { DayWeather, WeatherContext } from './weather';

/** A stored forecast older than this is treated as missing (GC-15). */
const WEATHER_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Look-back for the workout library, in local days ending today. */
const LIBRARY_DAYS = 365;
/** Look-back for "recently done" in explore, in local days ending today. */
const EXPLORE_HISTORY_DAYS = 90;
/** Shown instead of options that would be based on nothing. */
export const LIBRARY_EMPTY_NOTE = 'Library fills in after your first syncs.';

export interface TodayOptionsState {
  asOf: string;
  ceiling: Ceiling;
  options: TodayOption[];
  /** Informational note: the alert note, or the empty-library note. */
  note?: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Today and tomorrow from stored rows. A row older than `WEATHER_MAX_AGE_MS` counts as missing. */
export function weatherFromRows(
  rows: readonly {
    date: string;
    tempMinC: number;
    tempMaxC: number;
    precipMm: number;
    precipProbPct: number;
    windMaxKph: number;
    fetchedAt: Date;
  }[],
  limits: WeatherContext['limits'],
  now: Date,
  today: string = localDay(now)
): WeatherContext {
  const fresh = (date: string): DayWeather | null => {
    const r = rows.find((x) => x.date === date);
    if (!r || now.getTime() - r.fetchedAt.getTime() > WEATHER_MAX_AGE_MS) return null;
    return {
      date: r.date,
      tempMinC: r.tempMinC,
      tempMaxC: r.tempMaxC,
      precipMm: r.precipMm,
      precipProbPct: r.precipProbPct,
      windMaxKph: r.windMaxKph,
    };
  };
  return { today: fresh(today), tomorrow: fresh(addDays(today, 1)), limits };
}

/** Loads everything the Plan options need and runs the rules. Reads typed tables only. */
export async function getTodayOptions(
  db: Db,
  opts: { now?: Date } = {}
): Promise<TodayOptionsState> {
  const now = opts.now ?? new Date();
  const asOf = localDay(now);

  const settings = settingsRepo(db);
  const [
    { input, metricRows, sleepRows, activityRows: recentRows },
    libraryRows,
    slots,
    weatherRows,
    limits,
    place,
    placeZone,
  ] = await Promise.all([
    loadMetricInputs(db, asOf),
    activityRepo(db).range(addDays(asOf, -(LIBRARY_DAYS - 1)), asOf),
    youProfileRepo(db).activeSlots(),
    // A wide window; weatherFromRows picks the place's today and tomorrow.
    weatherDayRepo(db).range(addDays(asOf, -1), addDays(asOf, 2)),
    settings.get('weather.limits'),
    settings.get('weather.location'),
    settings.get('weather.timezone'),
  ]);
  // No place = no weather, even if rows linger. Forecast days follow the place's timezone.
  const weather = place
    ? weatherFromRows(
        weatherRows,
        limits ?? DEFAULT_WEATHER_LIMITS,
        now,
        placeZone ? localDayIn(now, placeZone) : asOf
      )
    : undefined;

  const metrics = computeMetrics(input);
  const library: Template[] = buildLibrary(libraryRows, asOf);

  const classified = libraryRows.flatMap((a) =>
    a.date === null
      ? []
      : [
          {
            date: a.date,
            family: sportFamily(a.typeKey),
            intensity: intensityOfRow(a),
            durationS: a.durationS,
          },
        ]
  );
  const recent: RecentFact[] = classified.flatMap((c) =>
    c.family === null ? [] : [{ family: c.family, intensity: c.intensity, date: c.date }]
  );
  const recentSessions: RecentSession[] = recentRows.flatMap((a) =>
    a.date === null
      ? []
      : [
          {
            date: a.date,
            cadence: a.avgRunCadence,
            kind: sportFamily(a.typeKey) === 'run' ? 'run' : 'other',
            intensity: classifyIntensity({
              zones: {
                z1: a.hrZone1S,
                z2: a.hrZone2S,
                z3: a.hrZone3S,
                z4: a.hrZone4S,
                z5: a.hrZone5S,
              },
              teAerobic: a.teAerobic,
              teAnaerobic: a.teAnaerobic,
            }),
          },
        ]
  );
  const easyDurations = classified.flatMap((c) =>
    c.intensity === 'easy' && c.durationS !== null && c.durationS > 0 ? [c.durationS] : []
  );

  // Last night is the sleep row dated asOf. A missing row (or no data in it) means no sleep cap.
  const lastSleep = sleepRows.find((r) => r.date === asOf);
  const lastNight: LastNightSleep | null = lastSleep
    ? { sleepSeconds: lastSleep.sleepSeconds, alignmentStatus: lastSleep.alignmentStatus }
    : null;

  const ceiling = ceilingFor({
    asOf,
    readiness: metrics.readiness,
    signals: metrics.signals,
    load: metrics.load,
    recent: recentSessions,
    medianEasyDurationS: median(easyDurations),
    morningWeights: metricRows.map((r) => ({ date: r.date, value: r.morningWeightG })),
    lastNight,
  });

  const historyFrom = addDays(asOf, -(EXPLORE_HISTORY_DAYS - 1));
  const explore = pickExplore(
    EXPLORE_CATALOG,
    library,
    ceiling,
    recent.filter((r) => r.date >= historyFrom),
    asOf,
    weatherPlan(weather)?.prefer ?? null
  );

  const options = todayOptions({
    library,
    ceiling,
    explore,
    today: asOf,
    trainingSlots: slots,
    recentActivities: recent,
    weather,
  });

  const note = library.length === 0 ? LIBRARY_EMPTY_NOTE : ceiling.note;
  return note === undefined ? { asOf, ceiling, options } : { asOf, ceiling, options, note };
}
