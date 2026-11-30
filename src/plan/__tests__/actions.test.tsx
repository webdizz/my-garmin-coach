/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DeleteSession, SessionSheet } from '../actions';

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

const EMPTY = {
  date: '2030-03-05',
  sport: '',
  sessionType: '',
  minutes: '',
  intensity: '' as const,
};

describe('plan actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('adds a session with minutes and refreshes the screen', async () => {
    fetchMock.mockResolvedValue(res(201, { ok: true, id: 'x' }));
    render(<SessionSheet mode="add" weekStart="2030-03-04" initial={EMPTY} />);
    fireEvent.change(screen.getByLabelText('Sport'), { target: { value: ' running ' } });
    fireEvent.change(screen.getByLabelText('Minutes (optional)'), { target: { value: '45' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add session' }));
    });
    expect(bodyOf(0)).toEqual({
      action: 'addSlot',
      weekStart: '2030-03-04',
      date: '2030-03-05',
      sport: 'running',
      sessionType: null,
      minutes: 45,
      intensity: null,
    });
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByLabelText('Sport')).toHaveValue('');
  });

  it('edits a session by id and clears blank optional fields', async () => {
    fetchMock.mockResolvedValue(res(200));
    render(
      <SessionSheet
        mode="edit"
        weekStart="2030-03-04"
        id="01ABC"
        initial={{
          ...EMPTY,
          sport: 'running',
          sessionType: 'tempo',
          minutes: '40',
          intensity: 'hard',
        }}
      />
    );
    fireEvent.change(screen.getByLabelText('Session (optional)'), { target: { value: '' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
    });
    expect(bodyOf(0)).toMatchObject({
      action: 'updateSlot',
      id: '01ABC',
      sessionType: null,
      intensity: 'hard',
    });
  });

  it('shows the server refusal message in an alert', async () => {
    fetchMock.mockResolvedValue(res(409, { error: 'slot is done; it cannot be edited' }));
    render(<SessionSheet mode="add" weekStart="2030-03-04" initial={{ ...EMPTY, sport: 'run' }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add session' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('slot is done; it cannot be edited');
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Sport')).toHaveValue('run');
  });

  it('falls back to a generic message when the refusal has no JSON body', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.reject(new Error('no body')),
    });
    render(<SessionSheet mode="add" weekStart="2030-03-04" initial={{ ...EMPTY, sport: 'run' }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add session' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.');
  });

  it('does not send a session without a sport', () => {
    render(<SessionSheet mode="add" weekStart="2030-03-04" initial={EMPTY} />);
    fireEvent.submit(screen.getByRole('form', { name: 'Add session' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deletes only after the user confirms', async () => {
    fetchMock.mockResolvedValue(res(200));
    const confirm = jest
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    render(<DeleteSession id="01ABC" label="Easy run" />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Easy run' }));
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Easy run' }));
    });
    expect(bodyOf(0)).toEqual({ action: 'deleteSlot', id: '01ABC' });
    expect(refresh).toHaveBeenCalled();
    confirm.mockRestore();
  });
});
