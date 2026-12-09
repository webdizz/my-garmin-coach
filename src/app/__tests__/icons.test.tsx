/** @jest-environment node */
import type { ReactElement } from 'react';
import AppleIcon, { contentType as appleType, size as appleSize } from '../apple-icon';
import Icon, { contentType, size } from '../icon';
import { BaselineMark } from '../baseline-mark';

const ImageResponse = jest.fn<object, [ReactElement, object]>(() => ({ kind: 'png' }));
jest.mock('next/og', () => ({
  ImageResponse: function MockImageResponse(el: ReactElement, opts: object) {
    return ImageResponse(el, opts);
  },
}));

describe('app icons', () => {
  beforeEach(() => {
    ImageResponse.mockClear();
  });

  it('exports a 64 pixel PNG favicon', () => {
    expect(size).toEqual({ width: 64, height: 64 });
    expect(contentType).toBe('image/png');
  });

  it('draws the Baseline mark at 64 pixels for the favicon', () => {
    const out = Icon();
    expect(out).toEqual({ kind: 'png' });
    const [el, opts] = ImageResponse.mock.calls[0];
    expect(el.type).toBe(BaselineMark);
    expect(el.props).toEqual({ size: 64 });
    expect(opts).toEqual({ width: 64, height: 64 });
  });

  it('exports a 180 pixel PNG for the home screen', () => {
    expect(appleSize).toEqual({ width: 180, height: 180 });
    expect(appleType).toBe('image/png');
  });

  it('draws the Baseline mark at 180 pixels for the home screen', () => {
    AppleIcon();
    const [el, opts] = ImageResponse.mock.calls[0];
    expect(el.type).toBe('div');
    expect((el.props as { style: object }).style).toEqual({
      display: 'flex',
      width: '100%',
      height: '100%',
      background: '#11161b',
    });
    expect(opts).toEqual({ width: 180, height: 180 });
    const mark = (el.props as { children: ReactElement<{ size: number }> }).children;
    expect(mark.type).toBe(BaselineMark);
    expect(mark.props.size).toBe(180);
  });
});
