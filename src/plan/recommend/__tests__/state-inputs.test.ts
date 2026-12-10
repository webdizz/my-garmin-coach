/** @jest-environment node */
import { createTestDb } from '@/db/testing';
import { activityRepo } from '@/db/repos/activity';
import { settingsRepo } from '@/db/repos/settings';
import { weatherDayRepo } from '@/db/repos/weather-day';
import { getTodayOptions } from '../state';

jest.mock('server-only', () => ({}));

// Synthetic activities only. Fixed clock: today is Sunday 10 March 2030, 09:00 local.
const NOW = new Date(2030, 2, 10, 9, 0, 0);
const YESTERDAY = '2030-03-09';
const LIBRARY_NOTE = 'Library fills in after your first syncs.';
const DAY_MS = 24 * 60 * 60 * 1000;

// Easy by training effect (aerobic 2.0, anaerobic 0).
const easy = (
  db: Awaited<ReturnType<typeof createTestDb>>,
  id: string,
  date: string,
  durationS: number,
  typeKey = 'running'
) => activityRepo(db).upsert(id, { date, typeKey, durationS, teAerobic: 2.0, teAnaerobic: 0 });

// Hard by training effect (anaerobic 2.5). Makes the ceiling easy today.
const hardYesterday = (db: Awaited<ReturnType<typeof createTestDb>>) =>
  activityRepo(db).upsert('hard-yesterday', {
    date: YESTERDAY,
    typeKey: 'kitesurfing',
    durationS: 7200,
    teAerobic: 1.0,
    teAnaerobic: 2.5,
  });

describe('easy-session median that caps the duration', () => {
  it('takes the median of the easy sessions, ignoring the hard one', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await easy(db, 'a', '2030-03-01', 3000);
    await easy(db, 'b', '2030-03-02', 1500);
    await easy(db, 'c', '2030-03-03', 2400);
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.max).toBe('easy');
    expect(state.ceiling.maxDurationS).toBe(2400);
  });

  it('uses the 45-minute default when there is no easy history at all', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.max).toBe('easy');
    expect(state.ceiling.maxDurationS).toBe(45 * 60);
  });

  it('averages the two middle values for an even count', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await easy(db, 'a', '2030-03-01', 1800);
    await easy(db, 'b', '2030-03-02', 3600);
    expect((await getTodayOptions(db, { now: NOW })).ceiling.maxDurationS).toBe(2700);
  });

  it('leaves out zero-second and unclassifiable sessions', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await easy(db, 'a', '2030-03-01', 1500);
    await easy(db, 'b', '2030-03-02', 2400);
    await easy(db, 'c', '2030-03-03', 3000);
    await easy(db, 'zero', '2030-03-04', 0);
    await activityRepo(db).upsert('unclassified', {
      date: '2030-03-05',
      typeKey: 'running',
      durationS: 9000,
    });
    expect((await getTodayOptions(db, { now: NOW })).ceiling.maxDurationS).toBe(2400);
  });

  it('ignores sessions older than the 365-day library window', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await easy(db, 'a', '2030-03-01', 1500);
    await easy(db, 'b', '2030-03-02', 2400);
    await easy(db, 'c', '2030-03-03', 3000);
    await easy(db, 'old', '2029-03-09', 9000);
    expect((await getTodayOptions(db, { now: NOW })).ceiling.maxDurationS).toBe(2400);
  });
});

describe('library window and note', () => {
  it('builds the library from recent sessions, so no empty-library note is shown', async () => {
    const db = await createTestDb();
    await easy(db, 'a', '2030-03-01', 1800);
    await easy(db, 'b', '2030-03-02', 1800);
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.some((o) => o.source === 'library')).toBe(true);
    expect(state.note).toBeUndefined();
  });

  it('shows the empty-library note when there is no library yet', async () => {
    const db = await createTestDb();
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.note).toBe(LIBRARY_NOTE);
  });

  it('leaves the note key out entirely when there is nothing to say', async () => {
    const db = await createTestDb();
    await easy(db, 'a', '2030-03-01', 1800);
    await easy(db, 'b', '2030-03-02', 1800);
    expect(Object.keys(await getTodayOptions(db, { now: NOW }))).not.toContain('note');
  });
});

describe('today’s weather', () => {
  it('uses the forecast for today and says so in the option reasons', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', { lat: 51.5, lon: -0.1, label: 'Testville' });
    await weatherDayRepo(db).upsert([
      {
        date: '2030-03-10',
        tempMinC: 8,
        tempMaxC: 12,
        precipMm: 20,
        precipProbPct: 90,
        windMaxKph: 20,
        fetchedAt: NOW,
      },
    ]);
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.some((o) => o.reason.startsWith('Raining or likely rain today'))).toBe(
      true
    );
  });

  it('on a wet day the explore pick is an indoor idea, with no outdoor warning', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', { lat: 51.5, lon: -0.1, label: 'Testville' });
    await weatherDayRepo(db).upsert([
      {
        date: '2030-03-10',
        tempMinC: 8,
        tempMaxC: 12,
        precipMm: 20,
        precipProbPct: 90,
        windMaxKph: 20,
        fetchedAt: NOW,
      },
    ]);
    const explore = (await getTodayOptions(db, { now: NOW })).options.find(
      (o) => o.source === 'explore'
    );
    expect(['mobility', 'strength', 'swim']).toContain(explore?.family);
    expect(explore?.reason).not.toContain('No indoor explore session fits');
  });

  it('ignores a forecast older than 24 hours', async () => {
    const db = await createTestDb();
    await settingsRepo(db).set('weather.location', { lat: 51.5, lon: -0.1, label: 'Testville' });
    await weatherDayRepo(db).upsert([
      {
        date: '2030-03-10',
        tempMinC: 8,
        tempMaxC: 12,
        precipMm: 20,
        precipProbPct: 90,
        windMaxKph: 20,
        fetchedAt: new Date(NOW.getTime() - DAY_MS - 1000),
      },
    ]);
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.some((o) => o.reason.includes('Raining'))).toBe(false);
  });
});

describe('impact streak from runs only', () => {
  const runs = (db: Awaited<ReturnType<typeof createTestDb>>, typeKey: string) =>
    Promise.all(
      ['2030-03-07', '2030-03-08', '2030-03-09'].map((date) =>
        activityRepo(db).upsert(`${typeKey}-${date}`, {
          date,
          typeKey,
          durationS: 2400,
          avgRunCadence: 160,
        })
      )
    );

  it('three high-cadence runs in a row flush the ceiling', async () => {
    const db = await createTestDb();
    await runs(db, 'running');
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.impactFlush).toBe(true);
    expect(state.ceiling.causes).toContain('3 consecutive impact days');
  });

  it('on a flush day the explore option is a walk or core session, never a run', async () => {
    const db = await createTestDb();
    await runs(db, 'running');
    const state = await getTodayOptions(db, { now: NOW });
    const explore = state.options.find((o) => o.source === 'explore');
    expect(['walk-brisk', 'strength-core']).toContain(explore?.id);
  });

  it('high cadence on a bike is not a run and does not flush', async () => {
    const db = await createTestDb();
    await runs(db, 'cycling');
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.ceiling.impactFlush).toBe(false);
  });
});

describe('explore history window', () => {
  // Yesterday's hard session is in family "other", which no explore idea uses.
  // A moderate walk means walk-brisk (easy) is still new, and it is the only walk idea.
  const walkModerate = (db: Awaited<ReturnType<typeof createTestDb>>, date: string) =>
    activityRepo(db).upsert(`walk-${date}`, {
      date,
      typeKey: 'walking',
      durationS: 2400,
      teAerobic: 3.5,
      teAnaerobic: 0,
    });

  it('a walk done 58 days ago still shapes the pick toward walking', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await walkModerate(db, '2030-01-11');
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.find((o) => o.source === 'explore')?.id).toBe('walk-brisk');
  });

  it('a walk done exactly 89 days ago is still inside the window', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await walkModerate(db, '2029-12-11');
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.find((o) => o.source === 'explore')?.id).toBe('walk-brisk');
  });

  it('a walk done 90 days ago falls outside the 90-day window and no longer counts', async () => {
    const db = await createTestDb();
    await hardYesterday(db);
    await walkModerate(db, '2029-12-10');
    const state = await getTodayOptions(db, { now: NOW });
    expect(state.options.find((o) => o.source === 'explore')?.id).not.toBe('walk-brisk');
  });
});

describe('yesterday’s family', () => {
  it('ranks a library template from another family ahead of yesterday’s family', async () => {
    const db = await createTestDb();
    await easy(db, 'run-1', '2030-01-05', 1800);
    await easy(db, 'run-2', '2030-01-06', 1800);
    await easy(db, 'ride-1', '2030-02-05', 1800, 'cycling');
    await easy(db, 'ride-2', '2030-02-06', 1800, 'cycling');
    // A long run yesterday: its own duration bucket, so not a template, but its family counts.
    await easy(db, 'yesterday', YESTERDAY, 5400);
    const state = await getTodayOptions(db, { now: NOW });
    const library = state.options.filter((o) => o.source === 'library').map((o) => o.id);
    expect(library).toEqual(['ride|easy|medium|-', 'run|easy|medium|-']);
  });

  it('on a day where the unweighted pick would be a swim, a wet day still gets an indoor idea', async () => {
    const db = await createTestDb();
    const later = new Date(2030, 2, 12, 9, 0, 0);
    await settingsRepo(db).set('weather.location', { lat: 51.5, lon: -0.1, label: 'Testville' });
    await weatherDayRepo(db).upsert([
      {
        date: '2030-03-12',
        tempMinC: 8,
        tempMaxC: 12,
        precipMm: 20,
        precipProbPct: 90,
        windMaxKph: 20,
        fetchedAt: later,
      },
    ]);
    const explore = (await getTodayOptions(db, { now: later })).options.find(
      (o) => o.source === 'explore'
    );
    expect(['mobility', 'strength', 'swim']).toContain(explore?.family);
  });
});
