/** @jest-environment jsdom */
import { type ReactElement, type ReactNode, Children } from 'react';
import { render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import LoginPage, { metadata } from '../page';

const sessionRef: { current: unknown } = { current: null };
jest.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
jest.mock('next/navigation', () => ({
  redirect: jest.fn(),
  useRouter: () => ({ replace: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('@/auth', () => ({ getSession: () => Promise.resolve(sessionRef.current) }));
jest.mock('@/auth/client', () => ({ authClient: {} }));

describe('Login page', () => {
  it('is titled for unlocking', () => {
    expect(metadata.title).toBe('Unlock · Baseline');
  });

  it('shows the app name, its tagline and the Face ID unlock control', () => {
    render(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Baseline' })).toBeInTheDocument();
    expect(screen.getByText("Know your baseline. Let's go.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlock with Face ID' })).toBeInTheDocument();
  });

  it('sends a signed-in visitor to the Today screen', async () => {
    sessionRef.current = { user: 'owner' };
    const main = LoginPage() as ReactElement<{ children: ReactNode }>;
    const suspense = Children.toArray(main.props.children).at(-1) as ReactElement<{
      children: ReactElement & { type: () => Promise<unknown> };
    }>;
    await suspense.props.children.type();
    expect(redirect).toHaveBeenCalledWith('/');
  });

  it('leaves a signed-out visitor on the login screen', async () => {
    sessionRef.current = null;
    jest.mocked(redirect).mockClear();
    const main = LoginPage() as ReactElement<{ children: ReactNode }>;
    const suspense = Children.toArray(main.props.children).at(-1) as ReactElement<{
      children: ReactElement & { type: () => Promise<unknown> };
    }>;
    expect(await suspense.props.children.type()).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });
});
