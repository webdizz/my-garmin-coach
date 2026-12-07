/** @jest-environment jsdom */
import { render, screen, within } from '@testing-library/react';
import { RangeControl } from '../range-control';

describe('RangeControl', () => {
  it('renders one link per range inside a nav labelled Range', () => {
    render(<RangeControl active="30D" />);
    const nav = screen.getByRole('navigation', { name: 'Range' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['7D', '30D', '90D', '6M']);
  });

  it('links 6M to the 180D range key', () => {
    render(<RangeControl active="30D" />);
    expect(screen.getByRole('link', { name: '6M' })).toHaveAttribute('href', '/trends?range=180D');
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('href', '/trends?range=7D');
  });

  it('marks only the active range with aria-current="page"', () => {
    render(<RangeControl active="180D" />);
    expect(screen.getByRole('link', { name: '6M' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '7D' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: '30D' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: '90D' })).not.toHaveAttribute('aria-current');
  });

  it('falls back to the default range when the active key is unknown', () => {
    render(<RangeControl active="1Y" />);
    expect(screen.getByRole('link', { name: '30D' })).toHaveAttribute('aria-current', 'page');
  });
});
