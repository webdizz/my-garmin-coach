import 'server-only';
import type { Db } from '../db/client';
import { vo2maxRepo } from '../db/repos/daily-metrics';
import { pickVo2Sport } from '@/db/vo2max-sports';
import { computeMetrics } from '../metrics';
import { loadMetricInputs } from '../metrics/load-inputs';
import type { Baseline, MetricsResult, ReadinessResult, Signal } from '../metrics/types';
import { addDays, lastDays } from '../metrics/dates';
import { baseline, median } from '../metrics/baselines';
import { minutesFromNoon, type DeltaTone } from './format';
import { getSyncStatus, type SyncStatus } from '../sync';
import { localDay } from '../you/state';
import type { SleepNightRow } from '../db/schema';

/** VO₂max is stored only when Garmin's value changes, so the latest reading can be old. */
const VO2_LOOKBACK_DAYS = 400;
const VO2_TREND_DAYS = 30;
const RHR_CHART_DAYS = 30;
const BASELINE_DAYS = 7;

export type Greeting = 'Good morning' | 'Good afternoon' | 'Good evening';

/** Everything the Today screen renders. Plain, serialisable data: dates are ISO strings. */
export interface TodayState {
  /** The day assessed. Always today, never a fallback to an older day. */
  asOf: string;
  dateLabel: string;
  greeting: Greeting;
  sync: { state: SyncStatus['state']; lastSuccessAt: string | null; nextPullAt: string };
  readiness: ReadinessResult;
  baselines: MetricsResult['baselines'];
  load: MetricsResult['load'];
  signals: Signal[];
  tiles: {
    hrv: { value: number | null; delta: number | null };
    sleep: {
      seconds: number | null;
      score: number | null;
      deepSeconds: number | null;
      /** Minutes against the 7-day average sleep; null without a baseline. */
      deltaMin: number | null;
    };
    rhr: { value: number | null; delta: number | null };
    vo2max: {
      value: number | null;
      sport: string | null;
      date: string | null;
      delta30d: number | null;
    };
    /** Body battery at wake, and the overnight gain (wake minus bedtime level). Null when missing. */
    battery: { wake: number | null; gain: number | null };
    /** Wake and bedtime for the day, with bedtime against the usual (median) bedtime. Display only. */
    sleepTiming: {
      startMs: number | null;
      endMs: number | null;
      bedtimeDeltaMin: number | null;
      tone: DeltaTone;
    };
  };
  /** Resting HR for the last 30 days, oldest first. `null` is a missing day, drawn as a gap. */
  rhr: {
    values: (number | null)[];
    /** Shaded 7-day baseline range, from the readings in that window. */
    band: [number, number] | null;
    /** Axis range from the data and the band, so the chart never uses fixed bounds. */
    min: number;
    max: number;
  };
}

export function greetingFor(hour: number): Greeting {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Finite numbers only: `Number.isFinite` is false for null, undefined and non-numbers. */
function present(values: (number | null | undefined)[]): number[] {
  return values.filter((v): v is number => Number.isFinite(v));
}

function vo2Tile(
  rows: { date: string; sport: string | null; vo2Max: number | null }[],
  asOf: string
): TodayState['tiles']['vo2max'] {
  const sport = pickVo2Sport(rows);
  const pool = sport ? rows.filter((r) => r.sport === sport) : rows;
  const latest = [...pool].reverse().find((r) => r.vo2Max !== null);
  const cutoff = addDays(asOf, -VO2_TREND_DAYS);
  const reference = pool.filter((r) => r.date <= cutoff && r.vo2Max !== null).at(-1);
  const delta =
    latest && reference && latest.vo2Max !== null && reference.vo2Max !== null
      ? latest.vo2Max - reference.vo2Max
      : null;
  return {
    value: latest?.vo2Max ?? null,
    sport: latest?.sport ?? null,
    date: latest?.date ?? null,
    delta30d: delta,
  };
}

/** Wake level and overnight gain. Gain is computed only when both levels are present. */
function batteryTile(sleep: SleepNightRow | undefined): TodayState['tiles']['battery'] {
  const atSleep = sleep?.bodyBatteryAtSleep ?? null;
  const wake = sleep?.bodyBatteryAtWake ?? null;
  return { wake, gain: atSleep !== null && wake !== null ? wake - atSleep : null };
}

/** Loads the Today screen. `running` is the live in-process sync flag. Reads typed tables only. */
function sleepDeltaMin(seconds: number | null, base: Baseline | null): number | null {
  return seconds !== null && base !== null ? (seconds - base.value) / 60 : null;
}

export async function getTodayState(
  db: Db,
  opts: { running: boolean; now?: Date }
): Promise<TodayState> {
  const now = opts.now ?? new Date();
  const asOf = localDay(now);
  const [{ input, metricRows, sleepRows }, vo2Rows, sync] = await Promise.all([
    loadMetricInputs(db, asOf),
    vo2maxRepo(db).range(addDays(asOf, -VO2_LOOKBACK_DAYS), asOf),
    getSyncStatus(db, { running: opts.running, now }),
  ]);

  const byDay = new Map(metricRows.map((r) => [r.date, r]));
  const sleepByDay = new Map(sleepRows.map((r) => [r.date, r]));
  const metrics = computeMetrics(input);

  const today = byDay.get(asOf);
  const sleepToday = sleepByDay.get(asOf);
  const hrvValue = today?.hrvLastNight ?? null;
  const rhrValue = today?.restingHr ?? null;
  const vs = (value: number | null, base: Baseline | null) =>
    value !== null && base !== null ? value - base.value : null;

  const bedtimeSeries = sleepRows.flatMap((r) =>
    r.date !== asOf && r.sleepStartLocalMs !== null
      ? [{ date: r.date, value: minutesFromNoon(r.sleepStartLocalMs) }]
      : []
  );
  const usualBedtime = baseline(bedtimeSeries, asOf, { reducer: median });
  const startMs = sleepToday?.sleepStartLocalMs ?? null;
  const bedtimeDeltaMin =
    usualBedtime && startMs !== null ? minutesFromNoon(startMs) - usualBedtime.value : null;
  const sleepTone: DeltaTone =
    bedtimeDeltaMin === null ? 'neutral' : sleepToday?.alignmentStatus === 'BEHIND' ? 'warn' : 'ok';

  const chartDays = lastDays(asOf, RHR_CHART_DAYS);
  const chartValues = chartDays.map((d) => byDay.get(d)?.restingHr ?? null);
  const baselineWindow = lastDays(addDays(asOf, -1), BASELINE_DAYS);
  const baselineValues = present(baselineWindow.map((d) => byDay.get(d)?.restingHr));
  // A baseline exists only with 4+ readings in this same 7-day window, so the values are never empty here.
  const band: [number, number] | null = metrics.baselines.rhr
    ? [Math.min(...baselineValues), Math.max(...baselineValues)]
    : null;
  const axis = [...present(chartValues), ...(band ?? [])];

  return {
    asOf,
    dateLabel: now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    greeting: greetingFor(now.getHours()),
    sync: {
      state: sync.state,
      lastSuccessAt: sync.lastSuccessAt,
      nextPullAt: sync.nextPullAt,
    },
    readiness: metrics.readiness,
    baselines: metrics.baselines,
    load: metrics.load,
    signals: metrics.signals,
    tiles: {
      hrv: { value: hrvValue, delta: vs(hrvValue, metrics.baselines.hrv) },
      sleep: {
        seconds: sleepToday?.sleepSeconds ?? null,
        score: sleepToday?.score ?? null,
        deepSeconds: sleepToday?.deepSeconds ?? null,
        deltaMin: sleepDeltaMin(sleepToday?.sleepSeconds ?? null, metrics.baselines.sleep),
      },
      rhr: { value: rhrValue, delta: vs(rhrValue, metrics.baselines.rhr) },
      vo2max: vo2Tile(vo2Rows, asOf),
      battery: batteryTile(sleepToday),
      sleepTiming: {
        startMs,
        endMs: sleepToday?.sleepEndLocalMs ?? null,
        bedtimeDeltaMin,
        tone: sleepTone,
      },
    },
    rhr: {
      values: chartValues,
      band,
      min: axis.length ? Math.min(...axis) : 0,
      max: axis.length ? Math.max(...axis) : 1,
    },
  };
}
