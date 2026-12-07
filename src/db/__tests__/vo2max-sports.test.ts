import { VO2_SPORTS, pickVo2Sport } from '../vo2max-sports';

describe('vo2max sports', () => {
  it('prefers running, then generic, and returns null otherwise', () => {
    expect(VO2_SPORTS).toEqual(['running', 'generic']);
    expect(pickVo2Sport([{ sport: 'cycling' }, { sport: 'running' }])).toBe('running');
    expect(pickVo2Sport([{ sport: 'generic' }])).toBe('generic');
    expect(pickVo2Sport([{ sport: 'cycling' }])).toBeNull();
  });
});
