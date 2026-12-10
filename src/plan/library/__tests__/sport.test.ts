import { isIndoor, isOutdoor, sportFamily } from '../sport';

describe('sportFamily table', () => {
  it('maps every known Garmin typeKey to its family', () => {
    const expected: Record<string, string> = {
      running: 'run',
      trail_running: 'run',
      treadmill_running: 'run',
      lap_swimming: 'swim',
      open_water_swimming: 'swim',
      cycling: 'ride',
      road_biking: 'ride',
      indoor_cycling: 'ride',
      strength_training: 'strength',
      walking: 'walk',
      hiking: 'walk',
      yoga: 'mobility',
      pilates: 'mobility',
      breathwork: 'mobility',
    };
    for (const [typeKey, family] of Object.entries(expected)) {
      expect(sportFamily(typeKey)).toBe(family);
    }
  });

  it('maps unknown non-empty keys to other and an empty key to null', () => {
    expect(sportFamily('kitesurfing')).toBe('other');
    expect(sportFamily('')).toBeNull();
  });
});

describe('isIndoor', () => {
  it('is true for strength, mobility and swim (GC-54)', () => {
    expect(isIndoor('strength')).toBe(true);
    expect(isIndoor('mobility')).toBe(true);
    expect(isIndoor('swim')).toBe(true);
    expect(isIndoor('run')).toBe(false);
    expect(isIndoor('ride')).toBe(false);
    expect(isIndoor('walk')).toBe(false);
    expect(isIndoor('other')).toBe(false);
  });
});

describe('isOutdoor', () => {
  it('is true for run, ride, walk and other', () => {
    expect(isOutdoor('run')).toBe(true);
    expect(isOutdoor('ride')).toBe(true);
    expect(isOutdoor('walk')).toBe(true);
    expect(isOutdoor('other')).toBe(true);
  });

  it('is false for indoor and neutral families', () => {
    expect(isOutdoor('strength')).toBe(false);
    expect(isOutdoor('mobility')).toBe(false);
    expect(isOutdoor('swim')).toBe(false);
    expect(isOutdoor('')).toBe(false);
  });
});
