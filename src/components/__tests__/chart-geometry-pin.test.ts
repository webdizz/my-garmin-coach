import { lineGeometry } from '../chart-geometry';

// Pinned before GC-14 added null-gap support. All-number input must stay byte-identical: Plan and
// Trends use these charts and must not change.
describe('lineGeometry all-number output is pinned', () => {
  it('straight line', () => {
    expect(lineGeometry([1, 2, 3])).toEqual({
      path: 'M6.0 114.0 L180.0 60.0 L354.0 6.0',
      area: 'M6.0 114.0 L180.0 60.0 L354.0 6.0 L354.0 120 L6.0 120Z',
      endX: 354,
      endY: 6,
      hasEnd: true,
      bandY: null,
      gridY: [6, 42, 78, 114],
    });
  });

  it('flat series', () => {
    expect(lineGeometry([4, 4, 4])).toEqual({
      path: 'M6.0 114.0 L180.0 114.0 L354.0 114.0',
      area: 'M6.0 114.0 L180.0 114.0 L354.0 114.0 L354.0 120 L6.0 120Z',
      endX: 354,
      endY: 114,
      hasEnd: true,
      bandY: null,
      gridY: [6, 42, 78, 114],
    });
  });

  it('banded series with explicit min and max', () => {
    expect(lineGeometry([1, 2, 3, 2], { min: 0, max: 4, band: [1, 3] })).toEqual({
      path: 'M6.0 87.0 L122.0 60.0 L238.0 33.0 L354.0 60.0',
      area: 'M6.0 87.0 L122.0 60.0 L238.0 33.0 L354.0 60.0 L354.0 120 L6.0 120Z',
      endX: 354,
      hasEnd: true,
      endY: 60,
      bandY: { top: 33, height: 54 },
      gridY: [6, 42, 78, 114],
    });
  });

  it('single point', () => {
    expect(lineGeometry([5])).toEqual({
      path: 'M180.0 114.0',
      area: 'M180.0 114.0 L180.0 120 L180.0 120Z',
      endX: 180,
      endY: 114,
      hasEnd: true,
      bandY: null,
      gridY: [6, 42, 78, 114],
    });
  });

  it('resting-HR style series with fixed range', () => {
    expect(lineGeometry([52, 53, 51, 54, 58, 55, 50], { min: 46, max: 60 })).toEqual({
      path: 'M6.0 67.7 L64.0 60.0 L122.0 75.4 L180.0 52.3 L238.0 21.4 L296.0 44.6 L354.0 83.1',
      area: 'M6.0 67.7 L64.0 60.0 L122.0 75.4 L180.0 52.3 L238.0 21.4 L296.0 44.6 L354.0 83.1 L354.0 120 L6.0 120Z',
      endX: 354,
      endY: 83.14285714285714,
      hasEnd: true,
      bandY: null,
      gridY: [6, 42, 78, 114],
    });
  });

  it('empty series', () => {
    expect(lineGeometry([])).toEqual({
      path: '',
      area: '',
      endX: 180,
      endY: 60,
      hasEnd: false,
      bandY: null,
      gridY: [6, 42, 78, 114],
    });
  });
});
