/** @jest-environment node */
import { createScheduler } from '../scheduler';

// Synthetic data only. NOW is 2030-01-10 12:00 UTC: the next slot is 18:00, the previous 09:30.
const NOW = new Date(Date.UTC(2030, 0, 10, 12, 0));
const at = (h: number, m: number, day = 10) => new Date(Date.UTC(2030, 0, day, h, m));

/** A fake timer: records each armed delay and lets the test fire it on demand. */
function fakeTimers() {
  const armed: { fn: () => void; ms: number; handle: number }[] = [];
  const cleared: unknown[] = [];
  let next = 1;
  return {
    armed,
    cleared,
    setTimer: (fn: () => void, ms: number) => {
      const handle = next++;
      armed.push({ fn, ms, handle });
      return handle;
    },
    clearTimer: (handle: unknown) => {
      cleared.push(handle);
    },
    fireLast: () => {
      armed[armed.length - 1].fn();
    },
  };
}

const flush = () => new Promise((r) => setImmediate(r));

describe('scheduler: slots and timers', () => {
  it('uses the sync slots by default, arming the next 18:00 slot', async () => {
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    expect(t.armed[0].ms).toBe(6 * 3600_000);
    s.stop();
  });

  it('uses the slots given in options, not the defaults', async () => {
    const log = jest.fn();
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      slots: [{ hour: 13, minute: 15 }],
      lastSuccessAt: async () => at(13, 15, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log,
    });
    await s.start();
    expect(log).toHaveBeenCalledWith(`next scheduled pull at ${at(13, 15, 10).toISOString()}`);
    expect(t.armed[0].ms).toBe(at(13, 15, 10).getTime() - NOW.getTime());
    s.stop();
  });

  it('a last success exactly at the previous slot is not missed: no catch-up', async () => {
    const run = jest.fn(async () => {});
    const t = fakeTimers();
    const s = createScheduler({
      run,
      lastSuccessAt: async () => at(9, 30, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    expect(run).not.toHaveBeenCalled();
    s.stop();
  });

  it('a second start while running does nothing', async () => {
    const log = jest.fn();
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log,
    });
    await s.start();
    await s.start();
    expect(log.mock.calls.filter((c) => c[0] === 'scheduler started')).toHaveLength(1);
    expect(t.armed).toHaveLength(1);
    s.stop();
  });

  it('arms no timer after stop, even when a pull that was in flight completes', async () => {
    let finish: () => void = () => {};
    const run = jest.fn(() => new Promise<void>((r) => (finish = r)));
    const t = fakeTimers();
    const s = createScheduler({
      run,
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    t.fireLast();
    const before = t.armed.length;
    s.stop();
    finish();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(t.armed.length).toBe(before);
  });

  it('stop clears the armed timer once, and a second stop clears nothing more', async () => {
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    s.stop();
    s.stop();
    expect(t.cleared).toEqual([t.armed[0].handle]);
  });

  it('stop before start clears nothing', () => {
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => undefined,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    s.stop();
    expect(t.cleared).toEqual([]);
  });

  it('a slot fire runs the pull, then re-arms the next slot', async () => {
    const run = jest.fn(async () => {});
    const t = fakeTimers();
    const s = createScheduler({
      run,
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    expect(run).not.toHaveBeenCalled();
    t.fireLast();
    await flush();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(t.armed).toHaveLength(2);
    s.stop();
  });
});

describe('scheduler: default timer and logging', () => {
  it('uses the real timer with unref by default, and clears it on stop', async () => {
    const handle = { unref: jest.fn() };
    const setSpy = jest.spyOn(global, 'setTimeout').mockReturnValue(handle as never);
    const clearSpy = jest.spyOn(global, 'clearTimeout').mockImplementation(() => {});
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const s = createScheduler({
        run: async () => {},
        lastSuccessAt: async () => at(17, 0, 10),
        now: () => NOW,
      });
      await s.start();
      expect(setSpy).toHaveBeenCalledWith(expect.any(Function), 6 * 3600_000);
      expect(handle.unref).toHaveBeenCalledTimes(1);
      s.stop();
      expect(clearSpy).toHaveBeenCalledWith(handle);
      expect(info).toHaveBeenCalledWith('[sync] scheduler started');
      expect(info).toHaveBeenCalledWith(`[sync] next scheduled pull at ${at(18, 0).toISOString()}`);
    } finally {
      setSpy.mockRestore();
      clearSpy.mockRestore();
      info.mockRestore();
    }
  });
});

describe('scheduler: failures are reported, not thrown', () => {
  it('reports a rejected pull to onError and keeps the schedule', async () => {
    const boom = new Error('pull failed');
    const onError = jest.fn();
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {
        throw boom;
      },
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      onError,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    t.fireLast();
    await flush();
    await flush();
    expect(onError).toHaveBeenCalledWith(boom);
    expect(t.armed).toHaveLength(2);
    s.stop();
  });

  it('a throwing shouldRun is reported and the slot pull still runs', async () => {
    const gate = new Error('gate broke');
    const onError = jest.fn();
    const run = jest.fn(async () => {});
    const t = fakeTimers();
    const s = createScheduler({
      run,
      shouldRun: async () => {
        throw gate;
      },
      lastSuccessAt: async () => at(17, 0, 10),
      now: () => NOW,
      onError,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    t.fireLast();
    await flush();
    await flush();
    expect(onError).toHaveBeenCalledWith(gate);
    expect(run).toHaveBeenCalledTimes(1);
    s.stop();
  });

  it('a failing lastSuccessAt is reported and the scheduler still arms the next slot', async () => {
    const lookup = new Error('db down');
    const onError = jest.fn();
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {},
      lastSuccessAt: async () => {
        throw lookup;
      },
      now: () => NOW,
      onError,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await s.start();
    await flush();
    expect(onError).toHaveBeenCalledWith(lookup);
    expect(t.armed).toHaveLength(1);
    s.stop();
  });

  it('a failing catch-up pull does not throw out of start', async () => {
    const boom = new Error('catch-up failed');
    const onError = jest.fn();
    const t = fakeTimers();
    const s = createScheduler({
      run: async () => {
        throw boom;
      },
      lastSuccessAt: async () => undefined,
      now: () => NOW,
      onError,
      setTimer: t.setTimer,
      clearTimer: t.clearTimer,
      log: () => {},
    });
    await expect(s.start()).resolves.toBeUndefined();
    await flush();
    expect(onError).toHaveBeenCalledWith(boom);
    s.stop();
  });
});
