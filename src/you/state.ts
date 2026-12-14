import 'server-only';
import type { Db } from '../db/client';
import { youProfileRepo } from '../db/repos/you-profile';
import type { Feeling } from '../db/repos/you-profile';
import { getSyncStatus, type SyncStatus } from '../sync';
import type { NiggleRow } from '../db/schema';
import { settingsRepo } from '../db/repos/settings';
import { keyExpiry, type KeyExpiry } from './key-expiry';
import { weatherDayRepo } from '../db/repos/weather-day';

/** Everything the You screen renders. Plain, serialisable data: dates are ISO strings. */
export interface YouState {
  today: string;
  feeling: Feeling | null;
  niggles: {
    id: string;
    label: string;
    bodyArea: string | null;
    severity: number;
    startedOn: string;
  }[];
  goal: { event: string; date: string; target: string | null } | null;
  slots: { id: string; weekday: number; start: string; end: string; kind: string }[];
  sync: { state: SyncStatus['state']; lastSuccessAt: string | null; nextPullAt: string };
  /** True when Garmin rejected the key on the latest pulls (401), whatever the typed expiry date says. */
  keyInvalid: boolean;
  garminKey: 'configured' | 'missing';
  /** Expiry of the Garmin key, from the date the user entered. `unknown` until it is set. */
  keyExpiry: KeyExpiry;
  /** Where the forecast is fetched for, or null when weather is off. */
  weatherLocation: { label: string; lat: number; lon: number } | null;
  /** When the forecast was last stored (ISO), or null when it never was. */
  weatherFetchedAt: string | null;
  /** The saved free-text context (trimmed), or null when none is saved. */
  context: string | null;
}

/** Local calendar day as YYYY-MM-DD, using the server's local timezone. */
export function localDay(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Calendar day (YYYY-MM-DD) of `now` in the given IANA timezone. Forecast days follow the place. */
export function localDayIn(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  // Stryker disable next-line StringLiteral: equivalent; en-GB date parts always include year, month and day
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function toNiggle(row: NiggleRow): YouState['niggles'][number] {
  return {
    id: row.id,
    label: row.label,
    bodyArea: row.bodyArea,
    severity: row.severity,
    startedOn: row.startedOn,
  };
}

/** Loads the You screen state. `running` is the live in-process sync flag; `garminKey` is pass-through from the login status. */
export async function getYouState(
  db: Db,
  opts: { running: boolean; garminKey: 'configured' | 'missing'; now?: Date }
): Promise<YouState> {
  const now = opts.now ?? new Date();
  const today = localDay(now);
  const repo = youProfileRepo(db);
  const [checkin, niggles, goal, slots, sync, expiresOn, location, weatherAt, savedContext] =
    await Promise.all([
      repo.feelingOn(today),
      repo.activeNiggles(),
      repo.activeGoal(),
      repo.activeSlots(),
      getSyncStatus(db, { running: opts.running, now }),
      settingsRepo(db).get('garmin.keyExpiresOn'),
      settingsRepo(db).get('weather.location'),
      weatherDayRepo(db).latestFetchedAt(),
      settingsRepo(db).get('you.context'),
    ]);
  return {
    today,
    feeling: checkin?.feeling ?? null,
    niggles: niggles.map(toNiggle),
    goal: goal ? { event: goal.event, date: goal.date, target: goal.target } : null,
    slots: slots.map((s) => ({
      id: s.id,
      weekday: s.weekday,
      start: s.start,
      end: s.end,
      kind: s.kind,
    })),
    sync: { state: sync.state, lastSuccessAt: sync.lastSuccessAt, nextPullAt: sync.nextPullAt },
    keyInvalid: sync.keyInvalid.count > 0,
    garminKey: opts.garminKey,
    keyExpiry: keyExpiry(expiresOn, today),
    weatherLocation: location
      ? { label: location.label, lat: location.lat, lon: location.lon }
      : null,
    weatherFetchedAt: weatherAt ? weatherAt.toISOString() : null,
    context: savedContext ?? null,
  };
}
