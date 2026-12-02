import { InputError } from '@/db/input-error';
import { parseWeatherLocation } from '../location';

describe('parseWeatherLocation', () => {
  it('null clears it', () => {
    expect(parseWeatherLocation(null)).toBeNull();
  });

  it('accepts a valid place and trims the label', () => {
    expect(parseWeatherLocation({ lat: 50, lon: 30, label: '  Home ' })).toEqual({
      lat: 50,
      lon: 30,
      label: 'Home',
    });
  });

  it('rejects bad coordinates, labels and shapes, naming the field only', () => {
    expect(() => parseWeatherLocation({ lat: 91, lon: 0, label: 'x' })).toThrow(InputError);
    expect(() => parseWeatherLocation({ lat: 0, lon: -181, label: 'x' })).toThrow(InputError);
    expect(() => parseWeatherLocation({ lat: NaN, lon: 0, label: 'x' })).toThrow(InputError);
    expect(() => parseWeatherLocation({ lat: 0, lon: 0, label: '   ' })).toThrow(InputError);
    expect(() => parseWeatherLocation('50,30')).toThrow(InputError);
  });

  it('rejects a missing or blank coordinate rather than storing 0', () => {
    expect(() => parseWeatherLocation({ lat: null, lon: 30, label: 'x' })).toThrow(InputError);
    expect(() => parseWeatherLocation({ lat: 50, lon: undefined, label: 'x' })).toThrow(InputError);
  });
});
