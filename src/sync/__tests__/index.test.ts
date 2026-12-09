/** @jest-environment node */
jest.mock('server-only', () => ({}));

const HOUR = 3_600_000;

type RunOutcome = {
  runId: string;
  status: 'success' | 'error';
  stored: number;
  error?: string;
} | null;
type FakeService = { run: jest.Mock<Promise<RunOutcome>, []>; isRunning: () => boolean };
type SchedulerOpts = { run: () => Promise<void>; onError: (e: unknown) => void };

const interruptRunning = jest.fn(async () => undefined);
const lastSuccess = jest.fn(async () => undefined);
const keyInvalidStreak = jest.fn(async (): Promise<{ count: number; lastAt?: Date }> => ({
  count: 0,
}));
const createSyncService = jest.fn((): FakeService => ({
  run: jest.fn(async () => null),
  isRunning: () => false,
}));
const schedulerStart = jest.fn(async () => undefined);
const createScheduler = jest.fn<{ start: () => Promise<void>; stop: () => void }, [SchedulerOpts]>(
  () => ({ start: schedulerStart, stop: jest.fn() })
);

jest.mock('../../db', () => ({ getDb: jest.fn(async () => ({ fake: 'db' })) }));
jest.mock('../../db/repos/sync-run', () => ({
  syncRunRepo: () => ({ interruptRunning, lastSuccess, keyInvalidStreak }),
}));
jest.mock('../../garmin', () => ({ getGarminClient: () => ({ fake: 'client' }) }));
jest.mock('../scheduler', () => ({
  createScheduler: (o: SchedulerOpts) => createScheduler(o),
}));
jest.mock('../run', () => ({
  createSyncService: () => createSyncService(),
  describeError: (e: unknown) => (e instanceof Error ? e.message : 'unknown'),
}));

const KEY = Symbol.for('garminconnect.sync');

function resetSharedState() {
  Reflect.set(globalThis, KEY, undefined);
}

describe('sync index', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    resetSharedState();
  });

  it('builds the service once, after interrupting stale runs', async () => {
    const { getSyncService } = await import('../index');
    const a = await getSyncService();
    const b = await getSyncService();
    expect(b).toBe(a);
    expect(interruptRunning).toHaveBeenCalledTimes(1);
    expect(createSyncService).toHaveBeenCalledTimes(1);
  });

  it('clears the cached promise on failure so the next call retries', async () => {
    const { getSyncService } = await import('../index');
    interruptRunning.mockRejectedValueOnce(new Error('db down'));
    await expect(getSyncService()).rejects.toThrow('db down');
    await expect(getSyncService()).resolves.toBeDefined();
    expect(createSyncService).toHaveBeenCalledTimes(1);
  });

  it('starts the scheduler once per process', async () => {
    const { startSyncScheduler } = await import('../index');
    await startSyncScheduler();
    await startSyncScheduler();
    expect(createScheduler).toHaveBeenCalledTimes(1);
    expect(schedulerStart).toHaveBeenCalledTimes(1);
  });

  it('the scheduler gate lets a slot pull through when no key streak is active', async () => {
    const { startSyncScheduler } = await import('../index');
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      await startSyncScheduler();
      const [opts] = createScheduler.mock.calls[0] as unknown as [
        { shouldRun: (now: Date) => Promise<boolean> },
      ];
      await expect(opts.shouldRun(new Date())).resolves.toBe(true);
      expect(info).not.toHaveBeenCalledWith(expect.stringContaining('backing off'));
    } finally {
      info.mockRestore();
    }
  });

  it('the scheduler gate holds slot pulls while the key streak is active, and logs why', async () => {
    const { startSyncScheduler } = await import('../index');
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      const lastAt = new Date(Date.UTC(2030, 0, 10, 12, 0));
      keyInvalidStreak.mockResolvedValueOnce({ count: 1, lastAt });
      await startSyncScheduler();
      const [opts] = createScheduler.mock.calls[0] as unknown as [
        { shouldRun: (now: Date) => Promise<boolean> },
      ];
      await expect(opts.shouldRun(new Date(lastAt.getTime() + HOUR))).resolves.toBe(false);
      expect(info).toHaveBeenCalledWith(
        '[sync] scheduled pull skipped: Garmin key rejected, backing off'
      );
    } finally {
      info.mockRestore();
    }
  });

  it('a run error with no text is logged as an unknown error', async () => {
    const { startSyncScheduler, getSyncService } = await import('../index');
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await startSyncScheduler();
      const [opts] = createScheduler.mock.calls[0];
      const service = (await getSyncService()) as unknown as FakeService;
      service.run.mockResolvedValueOnce({ runId: 'r3', status: 'error', stored: 0 });
      await opts.run();
      expect(error).toHaveBeenCalledWith('[sync] run r3 (schedule) error: unknown error');
    } finally {
      error.mockRestore();
    }
  });

  it('a failed scheduler start clears the once-per-process flag and rethrows', async () => {
    const { startSyncScheduler } = await import('../index');
    const { getDb } = await import('../../db');
    (getDb as jest.Mock).mockRejectedValueOnce(new Error('no db'));
    await expect(startSyncScheduler()).rejects.toThrow('no db');
    expect(createScheduler).not.toHaveBeenCalled();
    await startSyncScheduler();
    expect(createScheduler).toHaveBeenCalledTimes(1);
  });

  it('logs skip, error, success and scheduler failures', async () => {
    const { startSyncScheduler, getSyncService } = await import('../index');
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await startSyncScheduler();
    const [opts] = createScheduler.mock.calls[0];
    const service = (await getSyncService()) as unknown as FakeService;

    service.run.mockResolvedValueOnce(null);
    await opts.run();
    expect(info).toHaveBeenCalledWith(expect.stringContaining('skipped'));

    service.run.mockResolvedValueOnce({ runId: 'r1', status: 'error', stored: 0, error: 'boom' });
    await opts.run();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('boom'));

    service.run.mockResolvedValueOnce({ runId: 'r2', status: 'success', stored: 4 });
    await opts.run();
    expect(info).toHaveBeenCalledWith(expect.stringContaining('4 day-payloads'));

    opts.onError(new Error('network'));
    expect(error).toHaveBeenLastCalledWith('[sync] scheduled pull failed:', 'network');

    info.mockRestore();
    error.mockRestore();
  });
});
