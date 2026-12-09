/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LockControls } from '../lock-controls';

const IDLE_MS = 60 * 60 * 1000;
const PING_MS = 30 * 1000;

const signOut = jest.fn(async () => ({}));
const getSession = jest.fn(async () => ({}));
const routerRef: { current: { replace: jest.Mock; refresh: jest.Mock } } = {
  current: { replace: jest.fn(), refresh: jest.fn() },
};

jest.mock('next/navigation', () => ({
  useRouter: () => routerRef.current,
}));
jest.mock('@/auth/client', () => ({
  authClient: {
    signOut: () => signOut(),
    getSession: () => getSession(),
  },
}));

describe('LockControls timers and listeners', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    routerRef.current = { replace: jest.fn(), refresh: jest.fn() };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('re-arms the idle timer on activity, so the lock is 60 minutes after the last touch', async () => {
    render(<LockControls />);
    await act(async () => {
      jest.advanceTimersByTime(IDLE_MS - 60 * 1000);
      window.dispatchEvent(new Event('pointerdown'));
    });
    await act(async () => {
      jest.advanceTimersByTime(60 * 1000);
    });
    expect(signOut).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(IDLE_MS);
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('pings the session only once more than 30 seconds have passed since the last ping', async () => {
    render(<LockControls />);
    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    expect(getSession).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(PING_MS - 1000);
      window.dispatchEvent(new Event('keydown'));
    });
    expect(getSession).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1000);
      window.dispatchEvent(new Event('scroll'));
    });
    expect(getSession).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
      window.dispatchEvent(new Event('scroll'));
    });
    expect(getSession).toHaveBeenCalledTimes(2);
  });

  it('listens to activity passively, so scrolling does not block', () => {
    const add = jest.spyOn(window, 'addEventListener');
    render(<LockControls />);
    const scroll = add.mock.calls.find((c) => c[0] === 'scroll');
    expect(scroll?.[2]).toEqual({ passive: true });
    expect(add.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(['pointerdown', 'keydown', 'scroll', 'touchstart'])
    );
  });

  it('cancels the idle timer on unmount, so nothing locks after the screen has gone', async () => {
    const { unmount } = render(<LockControls />);
    unmount();
    await act(async () => {
      jest.advanceTimersByTime(IDLE_MS + 1000);
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('locks through the router that is current, after the router object changes', async () => {
    const { rerender } = render(<LockControls />);
    const latest = { replace: jest.fn(), refresh: jest.fn() };
    routerRef.current = latest;
    rerender(<LockControls />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
    });
    expect(latest.replace).toHaveBeenCalledWith('/login');
    expect(latest.refresh).toHaveBeenCalledTimes(1);
  });

  it('idle-locks through the current router after it changes', async () => {
    const { rerender } = render(<LockControls />);
    const latest = { replace: jest.fn(), refresh: jest.fn() };
    routerRef.current = latest;
    rerender(<LockControls />);
    await act(async () => {
      jest.advanceTimersByTime(IDLE_MS);
    });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(latest.replace).toHaveBeenCalledWith('/login');
  });
});
