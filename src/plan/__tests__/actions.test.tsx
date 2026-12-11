/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PickOption, UndoPick } from '../actions';

const refresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), refresh }),
}));

const fetchMock = jest.fn();
const bodyOf = (call: number): unknown => JSON.parse(String(fetchMock.mock.calls[call][1].body));
const res = (status: number, json: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(json),
});

describe('plan actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('picks an option by id and refreshes the screen', async () => {
    fetchMock.mockResolvedValue(res(201, { ok: true }));
    render(<PickOption id="run-long-easy" label="Long easy run" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pick Long easy run' }));
    });
    expect(bodyOf(0)).toEqual({ action: 'pick', id: 'run-long-easy' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('undoes today’s pick', async () => {
    fetchMock.mockResolvedValue(res(200, { ok: true }));
    render(<UndoPick />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(bodyOf(0)).toEqual({ action: 'unpick' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the server refusal message and does not refresh', async () => {
    fetchMock.mockResolvedValue(res(409, { error: "today's pick is done" }));
    render(<UndoPick />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent("today's pick is done");
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows a generic message when the refusal has no readable body', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.reject(new Error('not json')),
    });
    render(<PickOption id="rest" label="Rest" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pick Rest' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.');
  });

  it('posts JSON to /api/plan', async () => {
    fetchMock.mockResolvedValue(res(200, { ok: true }));
    render(<UndoPick />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/plan');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('clears an earlier error once a later action succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(res(409, { error: 'first refusal' }))
      .mockResolvedValueOnce(res(200, { ok: true }));
    render(<UndoPick />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('first refusal');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('styles the pick button as primary and the undo button as secondary', () => {
    render(
      <>
        <PickOption id="rest" label="Rest" />
        <UndoPick />
      </>
    );
    const pick = screen.getByRole('button', { name: 'Pick Rest' });
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(pick).toHaveClass('btn', 'btn-primary', 'self-start');
    expect(undo).toHaveClass('btn', 'self-start');
    expect(undo).not.toHaveClass('btn-primary');
    for (const leftover of ['border', 'text-[var(--color-muted)]', 'rounded-lg']) {
      expect(pick).not.toHaveClass(leftover);
    }
  });
});
