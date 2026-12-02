import type { Evidence } from '@/metrics/types';
import type { WeatherLimits } from '@/db/repos/plan-rules';

/**
 * Starting values for the weather rules (GC-15). Tuned later on real data; tests pin them.
 * Temperature bounds come from the stored `weather.limits` setting, not from here.
 */
export const WEATHER_CONFIG = {
  /** Rain counts as wet from this many millimetres in the day. Inclusive. */
  wetMm: 1,
  /** Rain counts as wet from this chance of precipitation (%). Inclusive. */
  wetProbPct: 60,
  /** Strong wind from this many km/h (daily max). Inclusive. */
  windKph: 40,
} as const;

/** One forecast day as the ranking reads it. Local calendar day, metric units. */
export interface DayWeather {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipMm: number;
  precipProbPct: number;
  windMaxKph: number;
}

/** Weather input to today's options. A missing day means no weather for that day. */
export interface WeatherContext {
  today: DayWeather | null;
  tomorrow: DayWeather | null;
  limits: WeatherLimits;
}

/** `dry` leaves options as they are; `wet` and `extreme` both mean "stay in" today. */
type DayKind = 'dry' | 'wet' | 'extreme';

export interface DayVerdict {
  kind: DayKind;
  /** Short reasons, one per rule that applied. */
  causes: string[];
  /** The numbers behind each applied rule. */
  evidence: Evidence[];
}

function ev(metric: string, day: DayWeather, value: number, unit: string): Evidence {
  return { metric, from: day.date, to: day.date, value, unit, n: 1 };
}

/**
 * Classifies one forecast day. Rain (or a likely chance of it) makes the day `wet`; otherwise
 * heat, cold or strong wind make it `extreme`. Bounds are inclusive on the wet/wind side and
 * strict on the temperature side (above max, below min), matching `weatherOk`.
 */
export function classifyDay(day: DayWeather, limits: WeatherLimits): DayVerdict {
  const causes: string[] = [];
  const evidence: Evidence[] = [];
  const rainy =
    limits.noRain &&
    (day.precipMm >= WEATHER_CONFIG.wetMm || day.precipProbPct >= WEATHER_CONFIG.wetProbPct);
  if (rainy) {
    causes.push(`rain ${day.precipMm} mm, ${day.precipProbPct}% chance`);
    evidence.push(ev('precip_mm', day, day.precipMm, 'mm'));
    evidence.push(ev('precip_prob', day, day.precipProbPct, '%'));
    return { kind: 'wet', causes, evidence };
  }
  const heat = day.tempMaxC > limits.maxC;
  const cold = day.tempMinC < limits.minC;
  const wind = day.windMaxKph >= WEATHER_CONFIG.windKph;
  if (heat) causes.push(`heat up to ${day.tempMaxC} °C`);
  if (cold) causes.push(`cold down to ${day.tempMinC} °C`);
  if (wind) causes.push(`wind up to ${day.windMaxKph} km/h`);
  if (heat) evidence.push(ev('temp_max', day, day.tempMaxC, '°C'));
  if (cold) evidence.push(ev('temp_min', day, day.tempMinC, '°C'));
  if (wind) evidence.push(ev('wind_max', day, day.windMaxKph, 'km/h'));
  return causes.length > 0
    ? { kind: 'extreme', causes, evidence }
    : { kind: 'dry', causes, evidence };
}
