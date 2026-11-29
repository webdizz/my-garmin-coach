import { ImageResponse } from 'next/og';
import { BaselineMark } from './baseline-mark';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

// iOS rounds the corners itself, so the tile is drawn full-bleed.
export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', background: '#11161b' }}>
      <BaselineMark size={size.width} />
    </div>,
    size
  );
}
