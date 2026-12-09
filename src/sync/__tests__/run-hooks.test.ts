/** @jest-environment node */
// Projection and pick matching are mocked here so their reported counts can be set exactly.
// The real behaviour is covered in sync.test.ts.
import { createTestDb } from '../../db/testing';
import { GarminApiError, type GarminClient } from '../../garmin/client';
import { projectDays, projectFitnessAge } from '../../project';
import { matchPicks } from '../../plan/match';
import { createSyncService } from '../run';

jest.mock('../../project', () => ({
  projectDays: jest.fn(async () => ({ skipped: 0, failedDays: 0 })),
  projectFitnessAge: jest.fn(async () => undefined),
}));
jest.mock('../../plan/match', () => ({
  matchPicks: jest.fn(async () => ({ matched: 0 })),
}));

// Synthetic data only.
const NOW = new Date(Date.UTC(2030, 0, 10, 12, 0));
const fast = { retries: 0, sleep: async () => {} };

const projectDaysMock = projectDays as unknown as jest.Mock;
const projectFitnessAgeMock = projectFitnessAge as unknown as jest.Mock;
const matchPicksMock = matchPicks as unknown as jest.Mock;

function fakeClient(overrides: Partial<GarminClient> = {}): GarminClient {
  return {
    hrvDay: async () => null,
    hrvRange: async () => ({ hrvSummaries: [] }),
    sleepRange: async () => [{ calendarDate: '2030-01-09', sleepTimeSeconds: 1 } as never],
    restingHeartRate: async () => {
      throw new GarminApiError(204, '/rhr');
    },
    heartRateZones: async () => [],
    weightRange: async () => ({ dailyWeightSummaries: [] }),
    bodyBatteryRange: async () => [],
    stressRange: async () => [],
    dailySummary: async () => {
      throw new GarminApiError(204, '/summary');
    },
    fitnessAge: async () => ({}) as never,
    vo2MaxRange: async () => [],
    activities: async () => [],
    ...overrides,
  };
}

describe('sync service hooks', () => {
  let info: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    projectDaysMock.mockClear();
    projectFitnessAgeMock.mockClear();
    matchPicksMock.mockClear();
    projectDaysMock.mockResolvedValue({ skipped: 0, failedDays: 0 });
    matchPicksMock.mockResolvedValue({ matched: 0 });
    info = jest.spyOn(console, 'info').mockImplementation(() => {});
    error = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    info.mockRestore();
    error.mockRestore();
  });

  const infoMessages = () => info.mock.calls.map((c) => String(c[0]));

  it('projects the days that were stored, then fitness age for today', async () => {
    const db = await createTestDb();
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(projectDaysMock).toHaveBeenCalledTimes(1);
    const projected = projectDaysMock.mock.calls[0][1] as string[];
    expect([...projected].sort()).toEqual(['2030-01-09', '2030-01-10']);
    expect(projectFitnessAgeMock).toHaveBeenCalledWith(expect.anything(), '2030-01-10');
  });

  it('skips the day projection when nothing was stored, but still projects fitness age', async () => {
    const db = await createTestDb();
    await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
      specs: [],
    }).run('manual', { days: 3 });
    expect(projectDaysMock).not.toHaveBeenCalled();
    expect(projectFitnessAgeMock).toHaveBeenCalledTimes(1);
  });

  it('logs skipped activities and failed days when the projection reports either', async () => {
    const db = await createTestDb();
    projectDaysMock.mockResolvedValue({ skipped: 2, failedDays: 1 });
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(infoMessages()).toContain('[sync] projection skipped 2 activities, 1 days');
  });

  it('logs when only skipped activities are reported', async () => {
    const db = await createTestDb();
    projectDaysMock.mockResolvedValue({ skipped: 4, failedDays: 0 });
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(infoMessages()).toContain('[sync] projection skipped 4 activities, 0 days');
  });

  it('logs when only failed days are reported', async () => {
    const db = await createTestDb();
    projectDaysMock.mockResolvedValue({ skipped: 0, failedDays: 3 });
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(infoMessages()).toContain('[sync] projection skipped 0 activities, 3 days');
  });

  it('does not log a projection line when it skipped nothing', async () => {
    const db = await createTestDb();
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(infoMessages().some((m) => m.includes('projection skipped'))).toBe(false);
  });

  it('turns a projection exception into a [project] run error with a safe text', async () => {
    const db = await createTestDb();
    projectDaysMock.mockRejectedValue(new Error('Failed query: insert into daily_metric (?)'));
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days: 3 });
    expect(out?.status).toBe('error');
    expect(out?.error).toBe('[project] database query failed');
    expect(error).toHaveBeenCalled();
  });

  it('matches the stored days to plan picks and logs the count when some matched', async () => {
    const db = await createTestDb();
    matchPicksMock.mockResolvedValue({ matched: 2 });
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days: 3 });
    expect(matchPicksMock.mock.calls[0][1]).toContain('2030-01-09');
    expect(infoMessages()).toContain(`[sync] matched 2 plan picks`);
    expect(out?.status).toBe('success');
  });

  it('does not log or call the matcher when no plan pick matched', async () => {
    const db = await createTestDb();
    await createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast }).run(
      'manual',
      { days: 3 }
    );
    expect(matchPicksMock).toHaveBeenCalledTimes(1);
    expect(infoMessages().some((m) => m.includes('plan picks'))).toBe(false);
  });

  it('does not call the matcher when no day was stored', async () => {
    const db = await createTestDb();
    await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
      specs: [],
    }).run('manual', { days: 3 });
    expect(matchPicksMock).not.toHaveBeenCalled();
  });

  it('turns a match exception into a [match] run error and still succeeds on the pull', async () => {
    const db = await createTestDb();
    matchPicksMock.mockRejectedValue(new Error('match boom'));
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days: 3 });
    expect(out).toMatchObject({ status: 'error', error: '[match] match boom' });
    expect(out?.stored).toBeGreaterThan(0);
  });
});
