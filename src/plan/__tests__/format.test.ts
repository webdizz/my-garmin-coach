import { INTENSITY_LABEL } from '../format';

describe('INTENSITY_LABEL', () => {
  it('labels every intensity and the rest day with its display text', () => {
    expect(INTENSITY_LABEL).toEqual({
      easy: 'Easy',
      moderate: 'Moderate',
      hard: 'Hard',
      rest: 'Rest',
    });
  });
});
