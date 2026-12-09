import { GarminApiError } from '../../garmin/client';
import { isRateLimited, withBackoff } from '../backoff';

describe('isRateLimited', () => {
  it('is true only for a 429 from the Garmin API', () => {
    expect(isRateLimited(new GarminApiError(429, '/x'))).toBe(true);
    expect(isRateLimited(new GarminApiError(503, '/x'))).toBe(false);
    expect(isRateLimited(new GarminApiError(401, '/x'))).toBe(false);
    expect(isRateLimited(new Error('429'))).toBe(false);
  });
});

describe('withBackoff default sleep', () => {
  it('waits a real delay between retries when no sleep is injected', async () => {
    let n = 0;
    const out = await withBackoff(
      async () => {
        if (++n < 2) throw new GarminApiError(429, '/x');
        return 'ok';
      },
      { baseMs: 1, maxMs: 1 }
    );
    expect(out).toBe('ok');
    expect(n).toBe(2);
  });

  it('the default wait holds the retry back by the computed delay', async () => {
    let n = 0;
    const started = Date.now();
    await withBackoff(
      async () => {
        if (++n < 2) throw new GarminApiError(500, '/x');
        return 'ok';
      },
      { baseMs: 40, maxMs: 40 }
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(30);
  });
});
