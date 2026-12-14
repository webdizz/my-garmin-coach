/**
 * Sliding-window limit on outbound place searches, per process. The app is single-user, so one
 * budget is enough; the debounce in the browser is not a server-side guard.
 */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits: number[] = [];
  return {
    /** Records a search and returns true, or returns false when the window is full. */
    take(): boolean {
      const t = now();
      while (hits.length > 0 && t - hits[0] >= windowMs) hits.shift();
      if (hits.length >= max) return false;
      hits.push(t);
      return true;
    },
  };
}
