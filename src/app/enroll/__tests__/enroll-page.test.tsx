/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import EnrollPage, { metadata } from '../page';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('@/auth/client', () => ({ authClient: {} }));

describe('Enroll page', () => {
  it('is titled for adding this device', () => {
    expect(metadata.title).toBe('Add this device · Baseline');
  });

  it('explains what the passkey is for, and offers the create button', () => {
    render(<EnrollPage />);
    expect(screen.getByRole('heading', { name: 'Add this device' })).toBeInTheDocument();
    expect(
      screen.getByText('Creates a passkey on this device so Face ID can unlock the app.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create passkey' })).toBeEnabled();
  });
});
