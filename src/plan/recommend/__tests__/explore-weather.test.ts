import { DEFAULT_WEATHER_LIMITS } from '@/db/repos/plan-rules';
import { localDayIn } from '@/you/state';
import { isIndoor } from '../../library/sport';
import { EXPLORE_CATALOG, pickExplore, type ExploreEntry } from '../explore';
import { todayOptions } from '../options';
import type { Ceiling } from '../ceiling';

const TODAY = '2030-03-10';
const ceil = (max: Ceiling['max']): Ceiling => ({
  max,
  maxDurationS: null,
  causes: [],
  reasons: [],
  alert: false,
  impactFlush: false,
});
const WET = {
  date: TODAY,
  tempMinC: 8,
  tempMaxC: 12,
  precipMm: 20,
  precipProbPct: 90,
  windMaxKph: 20,
};
const OUTDOOR_EXPLORE: ExploreEntry = {
  key: 'run-tempo',
  family: 'run',
  kind: 'tempo',
  intensity: 'moderate',
  durationS: 2700,
  label: 'Tempo run',
  why: 'Comfortably hard.',
  phases: [],
};

describe('pickExplore weather preference', () => {
  it('prefers an indoor entry on a wet day when one fits the ceiling', () => {
    const pick = pickExplore(EXPLORE_CATALOG, [], ceil('hard'), [], TODAY, 'indoor');
    expect(isIndoor(pick.family)).toBe(true);
  });

  it('without a preference the pick is unchanged', () => {
    expect(pickExplore(EXPLORE_CATALOG, [], ceil('hard'), [], TODAY, null)).toEqual(
      pickExplore(EXPLORE_CATALOG, [], ceil('hard'), [], TODAY)
    );
  });
});

describe('explore weather note (bug 3)', () => {
  it('an outdoor explore on a wet day never says "ranked lower"', () => {
    const opts = todayOptions({
      library: [],
      ceiling: ceil('hard'),
      explore: OUTDOOR_EXPLORE,
      today: TODAY,
      trainingSlots: [],
      recentActivities: [],
      weather: { today: WET, tomorrow: null, limits: DEFAULT_WEATHER_LIMITS },
    });
    const explore = opts.find((o) => o.source === 'explore');
    expect(explore?.reason).not.toContain('ranked lower');
    expect(explore?.reason).toContain('No indoor explore session fits');
  });
});

describe('localDayIn (bug 4)', () => {
  it('reads the calendar day in the place timezone, not the server zone', () => {
    // 23:30 UTC on 10 March is already 11 March in Kyiv (UTC+2 in March).
    const now = new Date('2030-03-10T23:30:00Z');
    expect(localDayIn(now, 'Europe/Kyiv')).toBe('2030-03-11');
    expect(localDayIn(now, 'UTC')).toBe('2030-03-10');
  });
});
