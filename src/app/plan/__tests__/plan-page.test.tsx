/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import PlanPage from '../page';
import { PlanBody } from '../plan-body';

describe('Plan page', () => {
  it('renders a synchronous shell with the title before the body', () => {
    render(<PlanPage searchParams={Promise.resolve({})} />);
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument();
  });

  it('shows Thursday by default', async () => {
    render(await PlanBody({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Thursday' })).toBeInTheDocument();
    expect(screen.getByText('Easy run')).toBeInTheDocument();
  });

  it('shows the day selected in the URL, including a rest day', async () => {
    render(await PlanBody({ searchParams: Promise.resolve({ day: 'tue' }) }));
    expect(screen.getByRole('heading', { name: 'Tuesday' })).toBeInTheDocument();
    expect(screen.getByText('Recovery day.')).toBeInTheDocument();
  });

  it('flags a weather-risk session', async () => {
    render(await PlanBody({ searchParams: Promise.resolve({ day: 'sat' }) }));
    expect(screen.getByText('WEATHER RISK')).toBeInTheDocument();
  });

  it('uses the first value when the day parameter is repeated', async () => {
    render(await PlanBody({ searchParams: Promise.resolve({ day: ['tue', 'sat'] }) }));
    expect(screen.getByRole('heading', { name: 'Tuesday' })).toBeInTheDocument();
  });

  it('renders the Ask control as a truly disabled button, not a link', async () => {
    render(await PlanBody({ searchParams: Promise.resolve({ day: 'mon' }) }));
    const ask = screen.getByRole('button', { name: 'Ask' });
    expect(ask).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Ask' })).toBeNull();
  });
});
