import { firstParam } from '../search-params';

describe('firstParam', () => {
  it('returns a single value unchanged', () => {
    expect(firstParam('tue')).toBe('tue');
  });

  it('returns the first of repeated values', () => {
    expect(firstParam(['mon', 'tue'])).toBe('mon');
  });

  it('returns undefined when absent or empty', () => {
    expect(firstParam(undefined)).toBeUndefined();
    expect(firstParam([])).toBeUndefined();
  });
});
