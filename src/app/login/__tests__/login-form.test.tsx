/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LoginForm } from '../login-form';

const replace = jest.fn();
const refresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace, refresh }) }));

const signInPasskey = jest.fn<Promise<{ error: unknown }>, []>();
jest.mock('@/auth/client', () => ({
  authClient: { signIn: { passkey: () => signInPasskey() } },
}));

const UNLOCK = 'Unlock with Face ID';
const BUSY = 'Waiting for Face ID…';
const ERROR =
  'Face ID did not match. Try again, or enroll this device with npm run auth:enroll on the host.';

describe('LoginForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('offers the unlock button, enabled, and no error at first', () => {
    render(<LoginForm />);
    const button = screen.getByRole('button', { name: UNLOCK });
    expect(button).toBeEnabled();
    expect(button).toHaveClass('btn', 'btn-primary', 'w-full');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the waiting state and disables the button while the passkey prompt is open', async () => {
    let finish: (value: { error: unknown }) => void = () => undefined;
    signInPasskey.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<LoginForm />);
    fireEvent.click(screen.getByRole('button', { name: UNLOCK }));
    const busy = await screen.findByRole('button', { name: BUSY });
    expect(busy).toBeDisabled();
    await act(async () => {
      finish({ error: null });
    });
  });

  it('opens the app on success, replacing the login page and refreshing', async () => {
    signInPasskey.mockResolvedValue({ error: null });
    render(<LoginForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: UNLOCK }));
    });
    expect(signInPasskey).toHaveBeenCalledWith();
    expect(replace).toHaveBeenCalledWith('/');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the exact Face ID error on failure, without navigating, and lets the user retry', async () => {
    signInPasskey.mockResolvedValue({ error: { message: 'nope' } });
    render(<LoginForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: UNLOCK }));
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe(ERROR);
    expect(alert.querySelector('code')).toHaveTextContent('npm run auth:enroll');
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: UNLOCK })).toBeEnabled();
  });
});
