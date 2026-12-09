import { ProfileInputError } from '@/db/repos/you-profile';
import { parseKeyExpiry } from '../key-expiry';

describe('parseKeyExpiry input rules', () => {
  it('returns a real date unchanged and null for a cleared field', () => {
    expect(parseKeyExpiry('2030-12-31')).toBe('2030-12-31');
    expect(parseKeyExpiry(null)).toBeNull();
  });

  it('requires the whole value to be YYYY-MM-DD, with nothing before or after it', () => {
    expect(() => parseKeyExpiry('x2030-03-01')).toThrow(
      new ProfileInputError('expiresOn must be YYYY-MM-DD or null')
    );
    expect(() => parseKeyExpiry('2030-03-01x')).toThrow(
      new ProfileInputError('expiresOn must be YYYY-MM-DD or null')
    );
    expect(() => parseKeyExpiry(20300301)).toThrow(
      new ProfileInputError('expiresOn must be YYYY-MM-DD or null')
    );
  });

  it('rejects a well-formed string that is not a calendar date, with its own message', () => {
    expect(() => parseKeyExpiry('2030-02-30')).toThrow(
      new ProfileInputError('expiresOn is not a real date')
    );
    expect(() => parseKeyExpiry('2030-13-01')).toThrow(
      new ProfileInputError('expiresOn is not a real date')
    );
  });
});
