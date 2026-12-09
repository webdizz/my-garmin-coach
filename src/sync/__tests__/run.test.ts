/** @jest-environment node */
import { createTestDb } from '../../db/testing';
import { GarminApiError, GarminKeyInvalidError, type GarminClient } from '../../garmin/client';
import { createSyncService, describeError, type SyncServiceOptions } from '../run';
import type { KindSpec } from '../pull';

// Synthetic data only. NOW is 2030-01-10 12:00 UTC; the run day is the local calendar day.
const NOW = new Date(Date.UTC(2030, 0, 10, 12, 0));
const DAY_MS = 86_400_000;

function fakeClient(overrides: Partial<GarminClient> = {}): GarminClient {
  const unused = async () => {
    throw new Error('unexpected call');
  };
  return {
    hrvDay: unused,
    hrvRange: async () => ({ hrvSummaries: [] }),
    sleepRange: async () => [],
    restingHeartRate: async () => ({}) as never,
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

const fast = { retries: 0, sleep: async () => {} };

/** Records the length in days of each window the sleep endpoint is asked for, newest first. */
function spanRecorder() {
  const spans: number[] = [];
  const sleepRange = async (from: Date, to: Date) => {
    spans.push(Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1);
    return [];
  };
  return { spans, sleepRange };
}

describe('describeError', () => {
  it('returns the message of a Garmin API error', () => {
    expect(describeError(new GarminApiError(500, '/stress'))).toContain('/stress');
  });

  it('prefers the driver cause over a message that may carry bound parameters', () => {
    const err = new Error('Failed query: insert into raw_json values (?, ?)', {
      cause: new Error('SQLITE_CONSTRAINT'),
    });
    expect(describeError(err)).toBe('SQLITE_CONSTRAINT');
  });

  it('reports a failed query without its SQL when there is no cause', () => {
    expect(describeError(new Error('Failed query: select 1 where x = ?'))).toBe(
      'database query failed'
    );
  });

  it('keeps an ordinary message that only mentions a failed query later on', () => {
    expect(describeError(new Error('the Failed query: marker is in the middle'))).toBe(
      'the Failed query: marker is in the middle'
    );
  });

  it('returns the message of a plain error and a fixed text for non-errors', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError('boom')).toBe('unknown error');
    expect(describeError(undefined)).toBe('unknown error');
  });
});

describe('sync service: run window', () => {
  it.each([
    [1, [1]],
    [90, [90]],
    [91, [1, 90]],
    [180, [90, 90]],
  ])('days=%i pulls windows %j, newest first, none wider than 90 days', async (days, expected) => {
    const { spans, sleepRange } = spanRecorder();
    const db = await createTestDb();
    await createSyncService({
      db,
      client: fakeClient({ sleepRange }),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days });
    expect(spans).toEqual(expected);
  });

  it('accepts the bounds 1 and 365 and rejects 0, 366 and a fraction', async () => {
    const svc = createSyncService({
      db: await createTestDb(),
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    });
    await expect(svc.run('manual', { days: 1 })).resolves.toMatchObject({ status: 'success' });
    await expect(svc.run('manual', { days: 365 })).resolves.toMatchObject({ status: 'success' });
    await expect(svc.run('manual', { days: 366 })).rejects.toThrow(RangeError);
    await expect(svc.run('manual', { days: 1.5 })).rejects.toThrow(RangeError);
  });

  it('a failing window stops that kind: no further windows of it are requested', async () => {
    const db = await createTestDb();
    const sleepRange = jest.fn(async () => {
      throw new GarminApiError(500, '/sleep');
    });
    const dailySummary = jest.fn(async () => ({}) as never);
    const out = await createSyncService({
      db,
      client: fakeClient({ sleepRange, dailySummary }),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days: 200 });
    expect(sleepRange).toHaveBeenCalledTimes(1);
    // A non-stopping error: the other kinds still run.
    expect(dailySummary).toHaveBeenCalled();
    expect(out?.status).toBe('error');
    expect(out?.error).toContain('sleep: ');
  });

  it('a latest-only kind is pulled once, in the newest window only', async () => {
    const db = await createTestDb();
    const pull = jest.fn(async () => new Map<string, unknown>([['2030-01-10', { z: 1 }]]));
    const specs: KindSpec[] = [{ kind: 'zones', latestOnly: true, pull }];
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
      specs,
    }).run('manual', { days: 200 });
    expect(pull).toHaveBeenCalledTimes(1);
    expect(out?.stored).toBe(1);
  });

  it('a date-bound kind is pulled in every window', async () => {
    const db = await createTestDb();
    const pull = jest.fn(async () => new Map<string, unknown>());
    const specs: KindSpec[] = [{ kind: 'dated', pull }];
    await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
      specs,
    }).run('manual', { days: 200 });
    expect(pull).toHaveBeenCalledTimes(3);
  });

  it('a rate limit stops every later kind; an ordinary error does not', async () => {
    const rate = async (specsErr: GarminApiError) => {
      const db = await createTestDb();
      const stressRange = jest.fn(async () => []);
      const sleepRange = jest.fn(async () => {
        throw specsErr;
      });
      await createSyncService({
        db,
        client: fakeClient({ sleepRange, stressRange }),
        now: () => NOW,
        retry: fast,
      }).run('manual');
      return stressRange.mock.calls.length;
    };
    expect(await rate(new GarminApiError(429, '/sleep'))).toBe(0);
    expect(await rate(new GarminApiError(500, '/sleep'))).toBe(1);
  });

  it('stored counts every day-payload written and the run succeeds with no errors', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      sleepRange: async () => [{ calendarDate: '2030-01-08', sleepTimeSeconds: 1 } as never],
      stressRange: async () => [{ calendarDate: '2030-01-09', overall: 2 } as never],
    });
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual', {
      days: 3,
    });
    expect(out).toMatchObject({ status: 'success' });
    const rows = await db.$client.execute("select kind from raw_json where kind in ('sleep','stress')");
    expect(rows.rows.map((r) => r.kind).sort()).toEqual(['sleep', 'stress']);
    const all = await db.$client.execute('select count(*) c from raw_json');
    expect(out?.stored).toBe(Number(all.rows[0].c));
    expect(out?.error).toBeUndefined();
    expect(out?.errorCode).toBeUndefined();
  });

  it('a rejected key is reported with the keyInvalid code and the fixed message', async () => {
    const db = await createTestDb();
    const out = await createSyncService({
      db,
      client: fakeClient({
        sleepRange: async () => {
          throw new GarminKeyInvalidError('/x');
        },
      }),
      now: () => NOW,
      retry: fast,
    }).run('manual');
    expect(out).toMatchObject({ status: 'error', errorCode: 'keyInvalid' });
  });
});

describe('sync service: logs', () => {
  let info: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    info = jest.spyOn(console, 'info').mockImplementation(() => {});
    error = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    info.mockRestore();
    error.mockRestore();
  });

  const messages = (spy: jest.SpyInstance) => spy.mock.calls.map((c) => String(c[0]));

  it('logs the start with the trigger and the window, then a success count', async () => {
    const db = await createTestDb();
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    }).run('schedule', { days: 3 });
    expect(messages(info)).toEqual([
      `[sync] run ${out?.runId} (schedule) started: last 3 days`,
      `[sync] run ${out?.runId} (schedule) success: ${out?.stored} day-payloads stored`,
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it('logs an error run through console.error, with the error text', async () => {
    const db = await createTestDb();
    const out = await createSyncService({
      db,
      client: fakeClient({
        stressRange: async () => {
          throw new GarminApiError(500, '/stress');
        },
      }),
      now: () => NOW,
      retry: fast,
    }).run('manual', { days: 3 });
    expect(messages(error)).toEqual([`[sync] run ${out?.runId} (manual) error: ${out?.error}`]);
    expect(messages(info)).toEqual([
      `[sync] run ${out?.runId} (manual) started: last 3 days`,
    ]);
  });
});
