import { locationFromFields } from '../input';

const at = (lat: string, lon = '30') => locationFromFields({ label: 'Home', lat, lon });

describe('locationFromFields', () => {
  it('all three blank clears the location', () => {
    expect(locationFromFields({ label: ' ', lat: '', lon: '' })).toEqual({
      ok: true,
      location: null,
    });
  });

  it('accepts a point or a Portuguese decimal comma', () => {
    expect(at(' 50,45 ')).toEqual({ ok: true, location: { label: 'Home', lat: 50.45, lon: 30 } });
    expect(at('-30.5')).toEqual({ ok: true, location: { label: 'Home', lat: -30.5, lon: 30 } });
  });

  it('a blank, non-numeric, scientific or out-of-range coordinate is an error, never 0', () => {
    expect(at('').ok).toBe(false);
    expect(at('abc').ok).toBe(false);
    expect(at('1e3').ok).toBe(false);
    expect(at('91').ok).toBe(false);
    expect(at('50', '').ok).toBe(false);
  });

  it('a place name without coordinates is an error', () => {
    expect(locationFromFields({ label: 'Home', lat: '', lon: '' }).ok).toBe(false);
  });
});
