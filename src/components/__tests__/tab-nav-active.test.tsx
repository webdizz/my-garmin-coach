/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { TabNav } from '../tab-nav';

let pathname = '/';
jest.mock('next/navigation', () => ({
  usePathname: () => pathname,
}));

const ACTIVE = 'text-[var(--color-accent)]';
const IDLE = 'text-[var(--color-muted)]';

describe('TabNav active styling', () => {
  it('styles the current tab in the accent colour and the others muted', () => {
    pathname = '/plan';
    render(<TabNav />);
    expect(screen.getByRole('link', { name: 'Plan' })).toHaveClass(ACTIVE);
    expect(screen.getByRole('link', { name: 'Plan' })).not.toHaveClass(IDLE);
    expect(screen.getByRole('link', { name: 'Today' })).toHaveClass(IDLE);
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveClass(ACTIVE);
  });

  it('gives only the current tab aria-current, and no other tab one', () => {
    pathname = '/trends';
    render(<TabNav />);
    const current = screen.getAllByRole('link').filter((l) => l.hasAttribute('aria-current'));
    expect(current.map((l) => l.textContent)).toEqual(['Trends']);
    expect(screen.getByRole('link', { name: 'Trends' })).toHaveAttribute('aria-current', 'page');
  });

  it('matches the exact tab path, so a sub-path does not light up the parent tab', () => {
    pathname = '/trends/details';
    render(<TabNav />);
    expect(screen.getByRole('link', { name: 'Trends' })).not.toHaveAttribute('aria-current');
  });
});
