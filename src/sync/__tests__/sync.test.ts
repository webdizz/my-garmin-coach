/** @jest-environment node */
import { eq } from 'drizzle-orm';
import { createTestDb } from '../../db/testing';
import { activityRepo } from '../../db/repos/activity';
import { planRepo } from '../../db/repos/plan';
import { planSlot } from '../../db/schema';
import { rawJsonRepo } from '../../db/repos/raw-json';
import { syncRunRepo } from '../../db/repos/sync-run';
import { GarminApiError, GarminKeyInvalidError, type GarminClient } from '../../garmin/client';
import { withBackoff } from '../backoff';
import { createScheduler } from '../scheduler';
import { createSyncService } from '../run';
import { nextSlot, previousSlot } from '../slots';
import { getSyncStatus } from '../status';
import { isPickOptionId } from '@/plan/pick-id';

// Synthetic data only.
const NOW = new Date(Date.UTC(2030, 0, 10, 12, 0));

function fakeClient(overrides: Partial<GarminClient> = {}): GarminClient {
  const unused = async () => {
    throw new Error('unexpected call');
  };
  return {
    hrvDay: unused,
    hrvRange: async () => ({ hrvSummaries: [] }),
    sleepRange: async () => [{ calendarDate: '2030-01-08', sleepTimeSeconds: 100 } as never],
    restingHeartRate: async (d) => ({ calendarDate: String(d), restingHeartRate: 50 }) as never,
    heartRateZones: async () => [],
    weightRange: async () => ({ dailyWeightSummaries: [] }),
    bodyBatteryRange: async () => [],
    stressRange: async () => [],
    dailySummary: async () => ({ totalSteps: 1 }) as never,
    fitnessAge: async () => ({ fitnessAge: 30 }) as never,
    vo2MaxRange: async () => [],
    activities: async () => [],
    ...overrides,
  };
}

const fast = { retries: 2, sleep: async () => {} };

describe('slots', () => {
  it('finds next and previous slot', () => {
    const utc = (d: number, h: number, m: number) => new Date(Date.UTC(2030, 0, d, h, m));
    expect(nextSlot(NOW)).toEqual(utc(10, 18, 0));
    expect(nextSlot(utc(10, 23, 30))).toEqual(utc(11, 9, 30));
    expect(previousSlot(NOW)).toEqual(utc(10, 9, 30));
    expect(previousSlot(utc(10, 8, 0))).toEqual(utc(9, 23, 30));
  });

  it('is strict for next and inclusive for previous when now is exactly a slot', () => {
    const utc = (d: number, h: number, m: number) => new Date(Date.UTC(2030, 0, d, h, m));
    expect(nextSlot(utc(10, 18, 0))).toEqual(utc(10, 23, 30));
    expect(previousSlot(utc(10, 18, 0))).toEqual(utc(10, 18, 0));
  });
});

describe('withBackoff', () => {
  it('retries 429 then succeeds, doubling the delay', async () => {
    const delays: number[] = [];
    let n = 0;
    const out = await withBackoff(
      async () => {
        if (++n < 3) throw new GarminApiError(429, '/x');
        return 'ok';
      },
      { baseMs: 10, sleep: async (ms) => void delays.push(ms) }
    );
    expect(out).toBe('ok');
    expect(delays).toEqual([10, 20]);
  });

  it('does not retry a 400', async () => {
    let n = 0;
    await expect(
      withBackoff(async () => {
        n++;
        throw new GarminApiError(400, '/x');
      }, fast)
    ).rejects.toThrow();
    expect(n).toBe(1);
  });

  it('retries a 500 and gives up after exactly `retries` retries', async () => {
    let n = 0;
    await expect(
      withBackoff(async () => {
        n++;
        throw new GarminApiError(500, '/x');
      }, fast)
    ).rejects.toThrow();
    expect(n).toBe(3);
  });

  it('does not retry a 499 but retries a 429 and a 503', async () => {
    const calls = async (status: number) => {
      let n = 0;
      await expect(
        withBackoff(async () => {
          n++;
          throw new GarminApiError(status, '/x');
        }, fast)
      ).rejects.toThrow();
      return n;
    };
    expect(await calls(499)).toBe(1);
    expect(await calls(429)).toBe(3);
    expect(await calls(503)).toBe(3);
  });

  it('retries a request timeout and does not retry other plain errors', async () => {
    let n = 0;
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    await expect(
      withBackoff(async () => {
        n++;
        throw timeout;
      }, fast)
    ).rejects.toBe(timeout);
    expect(n).toBe(3);

    let m = 0;
    await expect(
      withBackoff(async () => {
        m++;
        throw new Error('boom');
      }, fast)
    ).rejects.toThrow('boom');
    expect(m).toBe(1);
  });

  it('uses Retry-After in place of the computed delay, capped at maxMs', async () => {
    const run = async (hint: number | undefined) => {
      const delays: number[] = [];
      let n = 0;
      await withBackoff(
        async () => {
          if (++n === 1) throw new GarminApiError(429, '/x', hint);
          return 'ok';
        },
        { baseMs: 10, maxMs: 15, sleep: async (ms) => void delays.push(ms) }
      );
      return delays;
    };
    expect(await run(7_000)).toEqual([15]);
    expect(await run(5)).toEqual([5]);
    expect(await run(undefined)).toEqual([10]);
  });
});

describe('sync service', () => {
  it('is idempotent: re-running a day does not duplicate rows', async () => {
    const db = await createTestDb();
    const svc = createSyncService({ db, client: fakeClient(), now: () => NOW, retry: fast });
    const first = await svc.run('manual');
    const second = await svc.run('manual');
    expect(first?.status).toBe('success');
    expect(second?.status).toBe('success');
    const rows = await db.$client.execute('select count(*) c from raw_json');
    expect(Number(rows.rows[0].c)).toBe(first?.stored);
  });

  it('skips empty placeholder rows instead of failing the run', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      sleepRange: async () => [
        { calendarDate: null, sleepTimeSeconds: null } as never,
        { calendarDate: '2030-01-08', sleepTimeSeconds: 100 } as never,
      ],
    });
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('success');
    const rows = await db.$client.execute("select date from raw_json where kind = 'sleep'");
    expect(rows.rows.map((r) => r.date)).toEqual(['2030-01-08']);
  });

  it('does not put bound parameters (health data) into the run error', async () => {
    const db = await createTestDb();
    const secret = 'SECRET-HRV-VALUE';
    const client = fakeClient({
      sleepRange: async () => [{ calendarDate: '2030-01-08', sleepTimeSeconds: secret } as never],
    });
    // Make the upsert fail: drop the table the repo writes to.
    await db.$client.execute('drop table raw_json');
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('error');
    expect(out?.error).not.toContain(secret);
    expect(out?.error).not.toContain('garmin');
  });

  it('records an error run and keeps other kinds', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      stressRange: async () => {
        throw new GarminApiError(500, '/stress');
      },
    });
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run(
      'schedule'
    );
    expect(out?.status).toBe('error');
    expect(out?.error).toContain('stress');
    expect(
      await rawJsonRepo(db).get({ source: 'garmin', kind: 'sleep', date: '2030-01-08' })
    ).toBeDefined();
    const status = await getSyncStatus(db, { running: false, now: NOW });
    expect(status.state).toBe('error');
    expect(status.lastSuccessAt).toBeNull();
  });

  it('stops after a 429 that exhausts retries', async () => {
    const db = await createTestDb();
    const dailySummary = jest.fn();
    const client = fakeClient({
      sleepRange: async () => {
        throw new GarminApiError(429, '/sleep');
      },
      dailySummary,
    });
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('error');
    expect(dailySummary).not.toHaveBeenCalled();
  });

  it('skips a second run while one is in flight', async () => {
    const db = await createTestDb();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const client = fakeClient({ sleepRange: async () => (await gate, []) });
    const svc = createSyncService({ db, client, now: () => NOW, retry: fast });
    const a = svc.run('manual');
    expect(svc.isRunning()).toBe(true);
    expect(await svc.run('manual')).toBeNull();
    release();
    await a;
    expect(svc.isRunning()).toBe(false);
  });

  it('projects stored days into typed rows after the run', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      restingHeartRate: async (d) => ({ calendarDate: String(d), restingHeartRate: 52 }) as never,
    });
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('success');
    const typed = await db.$client.execute(
      "select restingHr from daily_metric where date = '2030-01-10'"
    );
    expect(typed.rows).toEqual([expect.objectContaining({ restingHr: 52 })]);
  });

  it('turns a projection failure into a [project] run error and keeps the raw rows', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      restingHeartRate: async (d) => ({ calendarDate: String(d), restingHeartRate: 52 }) as never,
    });
    // Make the typed write fail: drop the table the projection writes to.
    await db.$client.execute('drop table daily_metric');
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('error');
    expect(out?.error).toContain('[project]');
    const raw = await db.$client.execute(
      "select count(*) c from raw_json where kind = 'resting_hr'"
    );
    expect(Number(raw.rows[0].c)).toBeGreaterThan(0);
  });

  it('links an open plan pick to a same-family activity after projection', async () => {
    const db = await createTestDb();
    // A stored day (resting HR is pulled for every day in the window) with a pick and a run that day.
    await planRepo(db).pickToday(
      { date: '2030-01-10', sport: 'run', sessionType: 'run-tempo' },
      isPickOptionId
    );
    await activityRepo(db).upsert('synthetic-run', {
      date: '2030-01-10',
      typeKey: 'running',
      durationS: 1800,
    });
    const out = await createSyncService({
      db,
      client: fakeClient(),
      now: () => NOW,
      retry: fast,
    }).run('manual');
    expect(out?.status).toBe('success');
    const [slot] = await db.select().from(planSlot).where(eq(planSlot.date, '2030-01-10'));
    expect(slot).toMatchObject({ status: 'done', sessionType: 'run-tempo' });
    expect(slot.activityId).not.toBeNull();
  });

  it('turns a match failure into a [match] run error and keeps the pull and projection', async () => {
    const db = await createTestDb();
    const client = fakeClient({
      restingHeartRate: async (d) => ({ calendarDate: String(d), restingHeartRate: 52 }) as never,
    });
    // Make the match step fail: drop the table it reads. The pull and projection still run first.
    await db.$client.execute('drop table plan_slot');
    const out = await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual');
    expect(out?.status).toBe('error');
    expect(out?.error).toContain('[match]');
    expect(out?.error).not.toContain('[project]');
    const typed = await db.$client.execute(
      'select count(*) c from daily_metric where restingHr = 52'
    );
    expect(Number(typed.rows[0].c)).toBeGreaterThan(0);
  });

  it('chunks long backfills into windows of at most 90 days', async () => {
    const db = await createTestDb();
    const spans: number[] = [];
    const client = fakeClient({
      sleepRange: async (from, to) => {
        spans.push(Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1);
        return [];
      },
    });
    await createSyncService({ db, client, now: () => NOW, retry: fast }).run('manual', {
      days: 200,
    });
    expect(spans).toEqual([20, 90, 90]);
  });

  it('pulls the 30-day first-sync window until a run succeeds, then the 3-day default', async () => {
    const db = await createTestDb();
    const spans: number[] = [];
    const client = fakeClient({
      sleepRange: async (from, to) => {
        spans.push(Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1);
        return [];
      },
    });
    const svc = createSyncService({ db, client, now: () => NOW, retry: fast });
    expect((await svc.run('manual'))?.status).toBe('success');
    expect((await svc.run('manual'))?.status).toBe('success');
    expect(spans).toEqual([30, 3]);
  });

  it('rejects an out-of-range days value', async () => {
    const svc = createSyncService({
      db: await createTestDb(),
      client: fakeClient(),
      now: () => NOW,
    });
    await expect(svc.run('manual', { days: 0 })).rejects.toThrow(RangeError);
  });
});

describe('interruptRunning', () => {
  it('fails runs left running by a restart', async () => {
    const db = await createTestDb();
    const runs = syncRunRepo(db);
    await runs.start('manual');
    await runs.interruptRunning();
    expect((await runs.latest())?.status).toBe('error');
  });
});

describe('scheduler', () => {
  it('logs start, next slot and catch-up', async () => {
    const log = jest.fn();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => undefined,
      now: () => NOW,
      setTimer: () => 0,
      clearTimer: () => {},
      log,
    });
    await s.start();
    const messages = log.mock.calls.map((c) => c[0] as string);
    expect(messages).toEqual([
      'scheduler started',
      `next scheduled pull at ${new Date(Date.UTC(2030, 0, 10, 18, 0)).toISOString()}`,
      'catch-up pull (last success never)',
    ]);
    s.stop();
  });

  it('catches up on start when the last slot was missed, then arms the next slot', async () => {
    const run = jest.fn(async () => {});
    const delays: number[] = [];
    const s = createScheduler({
      run,
      lastSuccessAt: async () => new Date(Date.UTC(2030, 0, 9, 10, 0)),
      log: () => {},
      now: () => NOW,
      setTimer: (_fn, ms) => void delays.push(ms),
      clearTimer: () => {},
    });
    await s.start();
    expect(run).toHaveBeenCalledTimes(1);
    expect(delays).toEqual([6 * 3600_000]);
    s.stop();
  });

  it('does not catch up when a pull succeeded after the last slot', async () => {
    const run = jest.fn(async () => {});
    const s = createScheduler({
      run,
      lastSuccessAt: async () => new Date(Date.UTC(2030, 0, 10, 10, 0)),
      log: () => {},
      now: () => NOW,
      setTimer: () => 0,
      clearTimer: () => {},
    });
    await s.start();
    expect(run).not.toHaveBeenCalled();
  });

  it('stops at once on a rejected key, records keyInvalid and does not retry', async () => {
    const db = await createTestDb();
    const dailySummary = jest.fn();
    const sleepRange = jest.fn(async () => {
      throw new GarminKeyInvalidError('/token');
    });
    const out = await createSyncService({
      db,
      client: fakeClient({ sleepRange, dailySummary }),
      now: () => NOW,
      retry: fast,
    }).run('schedule');
    expect(out?.status).toBe('error');
    expect(out?.errorCode).toBe('keyInvalid');
    expect(out?.error).toBe('Garmin rejected the API key (401)');
    expect(sleepRange).toHaveBeenCalledTimes(1);
    expect(dailySummary).not.toHaveBeenCalled();
    expect((await syncRunRepo(db).latest())?.errorCode).toBe('keyInvalid');
  });

  it('skips a slot fire when shouldRun says no, but still runs the startup catch-up', async () => {
    const run = jest.fn(async () => {});
    const shouldRun = jest.fn(async () => false);
    let fire: (() => void) | undefined;
    const s = createScheduler({
      run,
      shouldRun,
      lastSuccessAt: async () => undefined,
      log: () => {},
      now: () => NOW,
      setTimer: (fn) => {
        fire = fn;
        return 0;
      },
      clearTimer: () => {},
    });
    await s.start();
    expect(run).toHaveBeenCalledTimes(1); // catch-up is not gated
    fire?.();
    await new Promise((r) => setImmediate(r));
    expect(shouldRun).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1); // the slot fire was skipped
    s.stop();
  });
});
