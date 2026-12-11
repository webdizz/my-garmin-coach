/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EnrollForm } from '../enroll-form';

const replace = jest.fn();
const refresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace, refresh }) }));

const addPasskey = jest.fn<Promise<{ error: unknown }>, [unknown]>();
jest.mock('@/auth/client', () => ({
  authClient: { passkey: { addPasskey: (body: unknown) => addPasskey(body) } },
}));

const CREATE = 'Create passkey';
const BUSY = 'Waiting for Face ID…';
const ERROR =
  'This link is invalid, expired or already used. Run npm run auth:enroll on the host for a new one.';

/** Puts the enrollment token in the URL fragment, as the emailed link does. */
function setFragment(hash: string) {
  window.history.replaceState(null, '', `/enroll${hash}`);
}

describe('EnrollForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setFragment('');
  });

  it('styles the create button as a full-width primary button', () => {
    render(<EnrollForm />);
    expect(screen.getByRole('button', { name: CREATE })).toHaveClass(
      'btn',
      'btn-primary',
      'w-full'
    );
  });

  it('refuses to start without a token in the link, and says so', async () => {
    render(<EnrollForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: CREATE }));
    });
    expect(screen.getByRole('alert').textContent).toBe(ERROR);
    expect(addPasskey).not.toHaveBeenCalled();
  });

  it('registers the passkey with the token from the fragment, a device name and a session', async () => {
    setFragment('#tok-123');
    addPasskey.mockResolvedValue({ error: null });
    render(<EnrollForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: CREATE }));
    });
    expect(addPasskey).toHaveBeenCalledWith({
      name: 'This device',
      context: 'tok-123',
      createSession: true,
    });
  });

  it('removes the token from the address bar and opens the app once the passkey is created', async () => {
    setFragment('#tok-123');
    addPasskey.mockResolvedValue({ error: null });
    render(<EnrollForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: CREATE }));
    });
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/enroll');
    expect(replace).toHaveBeenCalledWith('/');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the token and shows the exact error when the server rejects it', async () => {
    setFragment('#spent');
    addPasskey.mockResolvedValue({ error: { message: 'used' } });
    render(<EnrollForm />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: CREATE }));
    });
    expect(screen.getByRole('alert').textContent).toBe(ERROR);
    expect(window.location.hash).toBe('#spent');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the waiting state while the passkey prompt is open', async () => {
    setFragment('#tok-9');
    let finish: (value: { error: unknown }) => void = () => undefined;
    addPasskey.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<EnrollForm />);
    fireEvent.click(screen.getByRole('button', { name: CREATE }));
    expect(await screen.findByRole('button', { name: BUSY })).toBeDisabled();
    await act(async () => {
      finish({ error: null });
    });
  });
});
