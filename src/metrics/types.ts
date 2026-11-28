/**
 * Input and output shapes of the metrics module (GC-12). Pure data: no Garmin, DB or UI types.
 * Dates are local calendar days as `YYYY-MM-DD`. Activities must already be grouped by the
 * LOCAL day of `startTimeLocal`; this module never converts time zones.
 */

/** One value per local day. `null` means Garmin had nothing for that day. */
export interface DailyPoint {
  date: string;
  value: number | null;
}

/** One activity's Garmin training load (`activityTrainingLoad`) on its local day. */
export interface ActivityLoad {
  date: string;
  load: number | null;
}

export interface MetricsInput {
  /** The day being assessed (usually today). Always passed in, never read from the clock. */
  asOf: string;
  /** Overnight HRV average, ms. */
  hrv: DailyPoint[];
  /** Resting heart rate, bpm. */
  rhr: DailyPoint[];
  /** Total sleep, seconds. */
  sleep: DailyPoint[];
  /** Garmin overall sleep score, 0-100. Optional. */
  sleepScore?: DailyPoint[];
  activities: ActivityLoad[];
}

/** The numbers behind a result, so the UI and the coach can cite them. */
export interface Evidence {
  metric: string;
  from: string;
  to: string;
  value: number;
  unit: string;
  /** Number of daily samples behind `value`. */
  n: number;
}

export interface Baseline {
  value: number;
  n: number;
  from: string;
  to: string;
}

export type LoadBand = 'low' | 'optimal' | 'high' | 'very_high';

export interface LoadResult {
  acute: number;
  /** Weekly load: 28-day sum scaled by days of history available (max 28). */
  chronic: number;
  /** `null` when there are fewer than 14 days of history or chronic load is 0. */
  ratio: number | null;
  band: LoadBand | null;
  /** Activities in the 28-day window with no Garmin load. They are not counted as 0. */
  missingLoad: number;
  evidence: Evidence[];
}

export type ReadinessLabel = 'ready' | 'good to train' | 'take it easy' | 'rest';

export interface ReadinessComponent {
  name: 'hrv' | 'rhr' | 'sleep' | 'load';
  value: number;
  baseline: number | null;
  /** 0-100. */
  subScore: number;
  /** Weight after renormalising over the inputs that were available. Sums to 1. */
  weight: number;
  evidence: Evidence[];
}

export type ReadinessResult =
  | { score: number; label: ReadinessLabel; components: ReadinessComponent[]; reason: null }
  | { score: null; label: null; components: ReadinessComponent[]; reason: string };

type SignalKind = 'rhr_up' | 'hrv_down' | 'rhr_up_hrv_down' | 'load_spike' | 'sleep_short';
type Severity = 'info' | 'watch' | 'alert';

export interface Signal {
  kind: SignalKind;
  severity: Severity;
  value: number;
  baseline: number | null;
  evidence: Evidence[];
  note: string;
}

export interface MetricsResult {
  baselines: { hrv: Baseline | null; rhr: Baseline | null; sleep: Baseline | null };
  load: LoadResult;
  readiness: ReadinessResult;
  signals: Signal[];
}
