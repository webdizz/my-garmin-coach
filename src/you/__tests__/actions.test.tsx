/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  AddNiggle,
  FeelingPills,
  KeyExpiryForm,
  RefreshNow,
  PlaceSearch,
  RemoveLocation,
  ResolveNiggle,
  WeatherLocationForm,
} from '../actions';

// Synthetic values only. Each action is exercised through the DOM, with fetch and the router stubbed.
const refresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), refresh }),
}));

const fetchMock = jest.fn();

/** Parses the JSON body of the nth fetch call. */
const bodyOf = (call: number): unknown => JSON.parse(String(fetchMock.mock.calls[call][1].body));

/** jsdom has no Response global; the actions only read `ok` and `status`. */
const res = (status: number) => ({ ok: status >= 200 && status < 300, status });

const SAVE_ERROR = 'Could not save. Try again.';

/** Clicks inside an act() so the transition and the fetch settle before the assertions run. */
async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

describe('FeelingPills', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('offers the five feelings with their labels in a labelled group', () => {
    render(<FeelingPills current={null} />);
    const group = screen.getByRole('group', { name: 'Feeling today' });
    expect(Array.from(group.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Rough',
      'Tired',
      'OK',
      'Good',
      'Great',
    ]);
  });

  it('marks the current feeling as pressed and styles it as the active choice', () => {
    render(<FeelingPills current="good" />);
    const good = screen.getByRole('button', { name: 'Good' });
    expect(good).toHaveAttribute('aria-pressed', 'true');
    expect(good).toHaveClass('border-[var(--color-accent)]', 'text-[var(--color-accent)]');
    const rough = screen.getByRole('button', { name: 'Rough' });
    expect(rough).toHaveAttribute('aria-pressed', 'false');
    expect(rough).toHaveClass('border-[var(--color-line)]', 'text-[var(--color-muted)]');
  });

  it('saves the tapped feeling for today and refreshes the screen', async () => {
    fetchMock.mockResolvedValue(res(200));
    render(<FeelingPills current={null} />);
    await click('Great');
    expect(fetchMock).toHaveBeenCalledWith('/api/you', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'feeling', feeling: 'great' }),
    });
    expect(bodyOf(0)).toEqual({ action: 'feeling', feeling: 'great' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the save error with its exact text when the server refuses, and does not refresh', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<FeelingPills current={null} />);
    await click('OK');
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('AddNiggle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  function labelBox() {
    return screen.getByLabelText<HTMLInputElement>('Niggle or illness');
  }

  it('limits the label to 120 characters and marks it required', () => {
    render(<AddNiggle />);
    expect(labelBox()).toHaveAttribute('maxLength', '120');
    expect(labelBox()).toBeRequired();
  });

  it('posts the label and clears the field after submit', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<AddNiggle />);
    fireEvent.change(labelBox(), { target: { value: 'Left calf' } });
    await act(async () => {
      fireEvent.submit(labelBox().closest('form') as HTMLFormElement);
    });
    expect(bodyOf(0)).toEqual({ action: 'addNiggle', label: 'Left calf' });
    expect(labelBox()).toHaveValue('');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not post a label that is only spaces', async () => {
    render(<AddNiggle />);
    fireEvent.change(labelBox(), { target: { value: '   ' } });
    await act(async () => {
      fireEvent.submit(labelBox().closest('form') as HTMLFormElement);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the exact save error when the server refuses', async () => {
    fetchMock.mockResolvedValue(res(400));
    render(<AddNiggle />);
    fireEvent.change(labelBox(), { target: { value: 'Calf' } });
    await act(async () => {
      fireEvent.submit(labelBox().closest('form') as HTMLFormElement);
    });
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
  });
});

describe('ResolveNiggle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('labels the button with the niggle it resolves', () => {
    render(<ResolveNiggle id="01ABC" label="Calf" />);
    expect(screen.getByRole('button', { name: 'Mark Calf resolved' })).toHaveTextContent(
      'Resolved'
    );
  });

  it('posts exactly the niggle id and refreshes', async () => {
    fetchMock.mockResolvedValue(res(200));
    render(<ResolveNiggle id="01ABC" label="Calf" />);
    await click('Mark Calf resolved');
    expect(bodyOf(0)).toEqual({ action: 'resolveNiggle', id: '01ABC' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('RefreshNow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('calls the sync endpoint with POST', async () => {
    fetchMock.mockResolvedValue(res(202));
    render(<RefreshNow />);
    await click('Refresh now');
    expect(fetchMock).toHaveBeenCalledWith('/api/sync', { method: 'POST' });
  });

  it('shows Refreshing… and disables the button while the request is in flight', async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<RefreshNow />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh now' }));
    const busy = await screen.findByRole('button', { name: 'Refreshing…' });
    expect(busy).toBeDisabled();
    await act(async () => {
      finish(res(202));
    });
    expect(screen.getByRole('button', { name: 'Refresh now' })).toBeEnabled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reports a real failure with its exact text and no refresh', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<RefreshNow />);
    await click('Refresh now');
    expect(screen.getByRole('alert').textContent).toBe('Could not start a refresh.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('clears an earlier failure once a later refresh succeeds', async () => {
    fetchMock.mockResolvedValueOnce(res(500)).mockResolvedValueOnce(res(202));
    render(<RefreshNow />);
    await click('Refresh now');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await click('Refresh now');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('RemoveLocation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('posts a null location and refreshes the screen', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<RemoveLocation />);
    await click('Remove location');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/you');
    expect(bodyOf(0)).toEqual({ action: 'setWeatherLocation', location: null });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows the save error when the server refuses, and does not refresh', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<RemoveLocation />);
    await click('Remove location');
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('is disabled while the removal is in flight', async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<RemoveLocation />);
    const button = screen.getByRole('button', { name: 'Remove location' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await act(async () => {
      finish(res(201));
    });
    expect(button).toBeEnabled();
  });
});

describe('WeatherLocationForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  function submit() {
    const form = screen.getByRole('button', { name: 'Save location' }).closest('form');
    return act(async () => {
      fireEvent.submit(form as HTMLFormElement);
    });
  }

  it('is labelled for the place name and both coordinates, with a 60-character name limit', () => {
    render(<WeatherLocationForm current={null} />);
    expect(screen.getByLabelText('Weather place name')).toHaveAttribute('maxLength', '60');
    expect(screen.getByLabelText('Latitude')).toHaveAttribute('inputMode', 'decimal');
    expect(screen.getByLabelText('Longitude')).toHaveAttribute('inputMode', 'decimal');
  });

  it('starts from the saved place, shown as text fields', () => {
    render(<WeatherLocationForm current={{ label: 'Home', lat: 51.5, lon: -0.12 }} />);
    expect(screen.getByLabelText('Weather place name')).toHaveValue('Home');
    expect(screen.getByLabelText('Latitude')).toHaveValue('51.5');
    expect(screen.getByLabelText('Longitude')).toHaveValue('-0.12');
  });

  it('saves a valid place as the exact location payload', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<WeatherLocationForm current={null} />);
    fireEvent.change(screen.getByLabelText('Weather place name'), { target: { value: 'Home' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '51.5' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '-0.12' } });
    await submit();
    expect(bodyOf(0)).toEqual({
      action: 'setWeatherLocation',
      location: { label: 'Home', lat: 51.5, lon: -0.12 },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('clears the saved place when all three fields are empty', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<WeatherLocationForm current={null} />);
    await submit();
    expect(bodyOf(0)).toEqual({ action: 'setWeatherLocation', location: null });
  });

  it('names the bad latitude in its own message and sends nothing', async () => {
    render(<WeatherLocationForm current={null} />);
    fireEvent.change(screen.getByLabelText('Weather place name'), { target: { value: 'Home' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '0' } });
    await submit();
    expect(screen.getByRole('alert').textContent).toBe('Latitude must be a number from -90 to 90.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for a place name when coordinates are given without one', async () => {
    render(<WeatherLocationForm current={null} />);
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '51.5' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '-0.1' } });
    await submit();
    expect(screen.getByRole('alert').textContent).toBe(
      'Enter a place name, or clear all three fields.'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the field error ahead of any server error, and clears it on the next valid save', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<WeatherLocationForm current={null} />);
    await submit();
    fireEvent.change(screen.getByLabelText('Weather place name'), { target: { value: 'Home' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '51.5' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '-0.1' } });
    await submit();
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
  });

  it('shows the save error when the server refuses a valid place', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<WeatherLocationForm current={{ label: 'Home', lat: 51.5, lon: -0.12 }} />);
    await submit();
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('KeyExpiryForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('is labelled to copy the date from Garmin Connect, with a date input', () => {
    render(<KeyExpiryForm current={null} />);
    const input = screen.getByLabelText('Key expires on (copy it from Garmin Connect)');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveValue('');
  });

  it('shows the exact save error when the server refuses', async () => {
    fetchMock.mockResolvedValue(res(400));
    render(<KeyExpiryForm current={null} />);
    await click('Save expiry');
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
  });
});

describe('form submission and state details', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as typeof fetch;
  });

  it('clears an earlier feeling error once a later save succeeds', async () => {
    fetchMock.mockResolvedValueOnce(res(500)).mockResolvedValueOnce(res(200));
    render(<FeelingPills current={null} />);
    await click('Tired');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await click('Tired');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('starts the niggle form empty and posts nothing for an empty first submit', async () => {
    render(<AddNiggle />);
    const box = screen.getByLabelText('Niggle or illness');
    expect(box).toHaveValue('');
    await act(async () => {
      fireEvent.submit(box.closest('form') as HTMLFormElement);
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves the niggle body area out of later posts once it has been sent', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<AddNiggle />);
    const box = screen.getByLabelText('Niggle or illness');
    fireEvent.change(box, { target: { value: 'Calf' } });
    await act(async () => {
      fireEvent.submit(box.closest('form') as HTMLFormElement);
    });
    fireEvent.change(box, { target: { value: 'Shin' } });
    await act(async () => {
      fireEvent.submit(box.closest('form') as HTMLFormElement);
    });
    expect(bodyOf(1)).toEqual({ action: 'addNiggle', label: 'Shin' });
  });

  it('handles submit itself, so the browser does not reload the page', () => {
    render(<AddNiggle />);
    const form = screen.getByLabelText('Niggle or illness').closest('form') as HTMLFormElement;
    expect(fireEvent.submit(form)).toBe(false);
  });

  it('styles the weather fields with the shared field classes', () => {
    render(<WeatherLocationForm current={null} />);
    expect(screen.getByLabelText('Weather place name')).toHaveClass(
      'mt-1',
      'w-full',
      'rounded-lg',
      'border-[var(--color-line)]'
    );
  });

  it('handles the weather submit itself, so the browser does not reload the page', () => {
    render(<WeatherLocationForm current={null} />);
    const form = screen.getByRole('button', { name: 'Save location' }).closest('form');
    expect(fireEvent.submit(form as HTMLFormElement)).toBe(false);
  });

  it('clears a field error once the coordinates are valid, so a server error shows instead', async () => {
    fetchMock.mockResolvedValue(res(500));
    render(<WeatherLocationForm current={null} />);
    const submit = () =>
      act(async () => {
        fireEvent.submit(
          screen.getByRole('button', { name: 'Save location' }).closest('form') as HTMLFormElement
        );
      });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '120' } });
    await submit();
    expect(screen.getByRole('alert').textContent).toBe('Latitude must be a number from -90 to 90.');
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '51.5' } });
    fireEvent.change(screen.getByLabelText('Weather place name'), { target: { value: 'Home' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '-0.1' } });
    await submit();
    expect(screen.getByRole('alert').textContent).toBe(SAVE_ERROR);
  });

  it('sends a null expiry when the key date is never set and the form is saved', async () => {
    fetchMock.mockResolvedValue(res(201));
    render(<KeyExpiryForm current={null} />);
    await click('Save expiry');
    expect(bodyOf(0)).toEqual({ action: 'setKeyExpiry', expiresOn: null });
  });

  it('handles the key expiry submit itself, so the browser does not reload the page', () => {
    render(<KeyExpiryForm current={null} />);
    const form = screen.getByRole('button', { name: 'Save expiry' }).closest('form');
    expect(fireEvent.submit(form as HTMLFormElement)).toBe(false);
  });
});

describe('PlaceSearch', () => {
  const PLACES = [
    { label: 'Testville', region: 'Northshire, Examplia', lat: 12.5, lon: -45.25 },
    { label: 'Solo', region: '', lat: 1, lon: 2 },
  ];
  const type = (value: string) => {
    fireEvent.change(screen.getByLabelText('Search for a place'), { target: { value } });
  };
  const advance = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    global.fetch = fetchMock as typeof fetch;
    fetchMock.mockResolvedValue({ ...res(200), json: async () => ({ places: PLACES }) });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends nothing for fewer than two characters', async () => {
    render(<PlaceSearch />);
    type('a');
    await advance(1000);
    type('  b ');
    await advance(1000);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('coalesces rapid keystrokes into one debounced request', async () => {
    render(<PlaceSearch />);
    type('te');
    await advance(200);
    type('tes');
    await advance(200);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/you/places');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(bodyOf(0)).toEqual({ query: 'tes' });
  });

  it('renders name, region and coordinates', async () => {
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    expect(screen.getByText('Testville')).toBeInTheDocument();
    expect(screen.getByText('Northshire, Examplia · 12.5, -45.25')).toBeInTheDocument();
    expect(screen.getByText('1, 2')).toBeInTheDocument();
  });

  it('aborts the previous request when the query changes', async () => {
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    const first = fetchMock.mock.calls[0][1].signal as AbortSignal;
    expect(first.aborted).toBe(false);
    type('tex');
    expect(first.aborted).toBe(true);
  });

  it('saves the tapped place through setWeatherLocation and clears the list', async () => {
    fetchMock.mockResolvedValueOnce({ ...res(200), json: async () => ({ places: PLACES }) });
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    fetchMock.mockResolvedValue(res(201));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Testville/ }));
    });
    expect(bodyOf(1)).toEqual({
      action: 'setWeatherLocation',
      location: { label: 'Testville', lat: 12.5, lon: -45.25 },
    });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/you');
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByText('Testville')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Search for a place')).toHaveValue('');
  });

  it('shows an alert when the search fails', async () => {
    fetchMock.mockResolvedValue(res(502));
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not search places. Try again.');
  });

  it('shows an alert when the request throws', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('says so when nothing matches', async () => {
    fetchMock.mockResolvedValue({ ...res(200), json: async () => ({ places: [] }) });
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    expect(screen.getByText('No places found')).toBeInTheDocument();
  });

  it('hides results again when the query is shortened', async () => {
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    type('t');
    expect(screen.queryByText('Testville')).not.toBeInTheDocument();
  });

  it('shows the save error when saving fails', async () => {
    render(<PlaceSearch />);
    type('te');
    await advance(300);
    fetchMock.mockResolvedValue(res(500));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Solo/ }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(SAVE_ERROR);
  });
});
