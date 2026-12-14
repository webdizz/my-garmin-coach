import { createLimiter } from '../rate-limit';

describe('createLimiter', () => {
  it('allows up to max hits inside the window, then refuses', () => {
    const t = 0;
    const limiter = createLimiter(2, 1000, () => t);
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(false);
  });

  it('frees a slot once the oldest hit leaves the window', () => {
    let t = 0;
    const limiter = createLimiter(2, 1000, () => t);
    limiter.take();
    t = 500;
    limiter.take();
    expect(limiter.take()).toBe(false);
    t = 1000;
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(false);
  });
});
