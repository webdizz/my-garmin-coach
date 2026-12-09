/** @jest-environment node */
jest.mock('server-only', () => ({}));

// Synthetic data only. The scheduler, DB and refresh are replaced so only the wiring is tested.
const KEY = Symbol.for('garminconnect.weather');
type Shared = { started?: boolean };
const shared = () => (globalThis as Record<symbol, Shared | undefined>)[KEY];

const DB = { fake: 'db' };
const latestFetchedAt = jest.fn(async () => new Date('2030-03-10T08:00:00Z'));
const getDb = jest.fn(async () => DB);
type RefreshOutcome = { status: 'skipped' } | { status: 'stored'; days: number };
const refreshWeather = jest.fn(
  async (_db: unknown, _now: Date): Promise<RefreshOutcome> => ({ status: 'skipped' })
);
const schedulerStart = jest.fn(async () => undefined);
const createScheduler = jest.fn((_options: SchedulerOptions) => ({
  start: schedulerStart,
  stop: jest.fn(),
}));

type SchedulerOptions = {
  slots: unknown;
  run: () => Promise<void>;
  lastSuccessAt: () => Promise<Date | undefined>;
  onError: (err: unknown) => void;
  log: (message: string) => void;
};

jest.mock('../../db', () => ({ getDb: () => getDb() }));
jest.mock('../../db/repos/weather-day', () => ({
  weatherDayRepo: () => ({ latestFetchedAt: () => latestFetchedAt() }),
}));
jest.mock('../../sync/scheduler', () => ({
  createScheduler: (o: SchedulerOptions) => createScheduler(o),
}));
jest.mock('../refresh', () => ({
  refreshWeather: (db: unknown, now: Date) => refreshWeather(db, now),
}));

import { WeatherFetchError } from '../client';
import { WEATHER_SLOTS } from '../schedule';
import { startWeatherScheduler } from '../index';

function options(): SchedulerOptions {
  const call = createScheduler.mock.calls[0];
  if (!call) throw new Error('scheduler not created');
  return call[0];
}

describe('startWeatherScheduler', () => {
  let info: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    // The module keeps a reference to the shared object, so reset the flag rather than the global.
    const state = shared();
    if (state) state.started = false;
    jest.clearAllMocks();
    info = jest.spyOn(console, 'info').mockImplementation(() => {});
    error = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    info.mockRestore();
    error.mockRestore();
  });

  it('starts the weather scheduler on the weather slots, once per process', async () => {
    await startWeatherScheduler();
    await startWeatherScheduler();
    expect(getDb).toHaveBeenCalledTimes(1);
    expect(createScheduler).toHaveBeenCalledTimes(1);
    expect(options().slots).toBe(WEATHER_SLOTS);
    expect(schedulerStart).toHaveBeenCalledTimes(1);
    expect(shared()?.started).toBe(true);
  });

  it('a failed start clears the flag and rethrows, so a later call can retry', async () => {
    getDb.mockRejectedValueOnce(new Error('db unavailable'));
    await expect(startWeatherScheduler()).rejects.toThrow('db unavailable');
    expect(shared()?.started).toBe(false);
    await startWeatherScheduler();
    expect(createScheduler).toHaveBeenCalledTimes(1);
  });

  it('the scheduler run refreshes forecasts for the app DB and logs the stored day count', async () => {
    refreshWeather.mockResolvedValueOnce({ status: 'stored', days: 2 });
    await startWeatherScheduler();
    await options().run();
    expect(refreshWeather).toHaveBeenCalledWith(DB, expect.any(Date));
    expect(info).toHaveBeenCalledWith('[weather] stored 2 forecast days');
  });

  it('the scheduler run is silent when the refresh was skipped', async () => {
    await startWeatherScheduler();
    await options().run();
    expect(info).not.toHaveBeenCalledWith(expect.stringContaining('stored'));
  });

  it('reports the last successful fetch time from the repo', async () => {
    await startWeatherScheduler();
    await expect(options().lastSuccessAt()).resolves.toEqual(new Date('2030-03-10T08:00:00Z'));
    expect(latestFetchedAt).toHaveBeenCalled();
  });

  it('logs a fetch error by its field name or status only', async () => {
    await startWeatherScheduler();
    options().onError(new WeatherFetchError('provider returned 503'));
    expect(error).toHaveBeenLastCalledWith(
      '[weather] forecast refresh failed: provider returned 503'
    );
  });

  it('logs any other error by its class name, and a non-error as unknown', async () => {
    await startWeatherScheduler();
    options().onError(new TypeError('secret 50.4'));
    expect(error).toHaveBeenLastCalledWith('[weather] forecast refresh failed: TypeError');
    options().onError('raw text');
    expect(error).toHaveBeenLastCalledWith('[weather] forecast refresh failed: unknown error');
  });

  it('forwards scheduler log lines with the weather prefix', async () => {
    await startWeatherScheduler();
    options().log('scheduler started');
    expect(info).toHaveBeenCalledWith('[weather] scheduler started');
  });
});
