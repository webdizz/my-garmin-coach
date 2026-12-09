/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import PlanPage, { metadata } from '../page';

const received: unknown[] = [];
jest.mock('@/components/mock-ui', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="screen">{children}</div>
  ),
}));
jest.mock('../plan-body', () => ({
  PlanBody: (props: { searchParams: unknown }) => {
    received.push(props.searchParams);
    return <p>plan body stub</p>;
  },
}));

describe('Plan page shell', () => {
  it('is titled for the plan', () => {
    expect(metadata.title).toBe('Plan · Baseline');
  });

  it('renders the plan body inside the screen and hands it the URL search params', async () => {
    const searchParams = Promise.resolve({ week: '2030-03-04' });
    render(<PlanPage searchParams={searchParams} />);
    expect(await screen.findByText('plan body stub')).toBeInTheDocument();
    expect(screen.getByTestId('screen')).toContainElement(screen.getByText('plan body stub'));
    expect(received[0]).toBe(searchParams);
  });
});
