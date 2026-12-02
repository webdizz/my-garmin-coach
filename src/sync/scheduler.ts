import { nextSlotOf, previousSlotOf, SYNC_SLOTS, type DailySlot } from './slots';

export interface SchedulerOptions {
  /** Daily fire times, local to UTC as in `slots.ts`. Defaults to the sync slots. */
  slots?: readonly DailySlot[];
  /** Run a scheduled pull. Rejections are reported to `onError`, never thrown. */
  run: () => Promise<unknown>;
  /** When the last successful pull finished, if ever. */
  lastSuccessAt: () => Promise<Date | undefined>;
  /**
   * Checked on each slot fire only (not the startup catch-up). `false` skips that fire.
   * A throw is reported to `onError` and the pull still runs: a broken gate must not stop pulls.
   */
  shouldRun?: (now: Date) => Promise<boolean>;
  now?: () => Date;
  onError?: (err: unknown) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  log?: (message: string) => void;
}

export interface Scheduler {
  start(): Promise<void>;
  stop(): void;
}

/**
 * Fires `run` at each slot (see `SYNC_SLOTS`). On start, runs once at once when the latest slot
 * already passed without a successful pull (first start, or the server was down).
 */
export function createScheduler(options: SchedulerOptions): Scheduler {
  const now = options.now ?? (() => new Date());
  const slots = options.slots ?? SYNC_SLOTS;
  const onError = options.onError ?? (() => {});
  const setTimer =
    options.setTimer ??
    ((fn, ms) => {
      const handle = setTimeout(fn, ms);
      handle.unref();
      return handle;
    });
  const clearTimer =
    options.clearTimer ??
    ((h) => {
      clearTimeout(h as NodeJS.Timeout);
    });
  const log =
    options.log ??
    ((m) => {
      console.info(`[sync] ${m}`);
    });
  let timer: unknown;
  let stopped = true;

  const fire = async () => {
    try {
      await options.run();
    } catch (err) {
      onError(err);
    }
  };

  const arm = () => {
    if (stopped) return;
    const slot = nextSlotOf(now(), slots);
    log(`next scheduled pull at ${slot.toISOString()}`);
    const delay = Math.max(0, slot.getTime() - now().getTime());
    timer = setTimer(() => {
      void fireSlot().finally(arm);
    }, delay);
  };

  const fireSlot = async () => {
    try {
      if (options.shouldRun && !(await options.shouldRun(now()))) return;
    } catch (err) {
      onError(err);
    }
    await fire();
  };

  return {
    async start() {
      if (!stopped) return;
      stopped = false;
      log('scheduler started');
      arm();
      try {
        const last = await options.lastSuccessAt();
        if (!last || last.getTime() < previousSlotOf(now(), slots).getTime()) {
          log(`catch-up pull (last success ${last ? last.toISOString() : 'never'})`);
          // Not awaited: a catch-up pull can take minutes and must not block server startup.
          void fire();
        }
      } catch (err) {
        onError(err);
      }
    },
    stop() {
      stopped = true;
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
    },
  };
}
