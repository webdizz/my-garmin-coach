/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import TrendsPage from '../page';
import { TrendsBody } from '../trends-body';

describe('Trends page', () => {
  it('renders a synchronous shell with the title', () => {
    render(<TrendsPage searchParams={Promise.resolve({})} />);
    expect(screen.getByRole('heading', { name: 'Trends' })).toBeInTheDocument();
  });

  it('defaults to the 30D range', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('link', { name: '30D' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'HRV, last 30 days' })).toBeInTheDocument();
  });

  it('honours a valid range in the URL', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: '7d' }) }));
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('img', { name: 'Resting HR, last 7 days' })).toBeInTheDocument();
  });

  it('falls back to 30D for an unknown range', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: 'bogus' }) }));
    expect(screen.getByRole('link', { name: '30D' })).toHaveAttribute('aria-current', 'page');
  });

  it('uses the first value when the range parameter is repeated', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({ range: ['7d', '90d'] }) }));
    expect(screen.getByRole('link', { name: '7D' })).toHaveAttribute('aria-current', 'page');
  });

  it('lists the sample activities', async () => {
    render(await TrendsBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('Tempo intervals')).toBeInTheDocument();
  });
});
