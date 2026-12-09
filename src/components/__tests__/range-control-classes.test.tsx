/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { RangeControl } from '../range-control';

const ACTIVE_BG = 'bg-[var(--color-surface-2)]';
const ACTIVE_TEXT = 'text-[var(--color-accent)]';
const IDLE_TEXT = 'text-[var(--color-muted)]';

describe('RangeControl styling', () => {
  it('highlights the active range with the raised surface and accent text', () => {
    render(<RangeControl active="7d" />);
    const seven = screen.getByRole('link', { name: '7D' });
    expect(seven).toHaveClass(ACTIVE_BG, ACTIVE_TEXT);
    expect(seven).toHaveClass('flex-1', 'rounded-md');
  });

  it('leaves the other ranges muted and without the active surface', () => {
    render(<RangeControl active="7d" />);
    const thirty = screen.getByRole('link', { name: '30D' });
    expect(thirty).toHaveClass(IDLE_TEXT);
    expect(thirty).not.toHaveClass(ACTIVE_BG);
    expect(thirty).not.toHaveClass(ACTIVE_TEXT);
  });
});
