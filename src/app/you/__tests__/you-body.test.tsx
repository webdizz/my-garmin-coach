/** @jest-environment jsdom */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createTestDb } from '@/db/testing';
import type { Db } from '@/db/client';
import { settingsRepo } from '@/db/repos/settings';
import { syncRunRepo } from '@/db/repos/sync-run';
import { youProfileRepo } from '@/db/repos/you-profile';
import { localDay } from '@/you/state';
import { YouBody } from '../you-body';

// Synthetic data only. The You body is rendered from a real test DB with the server-only inputs stubbed.
const dbRef: { db?: Db } = {};
const loginRef: { garminKey: 'configured' | 'missing' } = { garminKey: 'configured' };
const syncRef: { running: boolean } = { running: false };

jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ connection: () => Promise.resolve() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('@/db', () => ({ getDb: () => Promise.resolve(dbRef.db) }));
jest.mock('@/auth/status', () => ({
  getLoginStatus: () => Promise.resolve({ garminKey: loginRef.garminKey, lastSyncAt: null }),
}));
jest.mock('@/sync', () => {
  const actual = jest.requireActual<typeof import('@/sync')>('@/sync');
  return {
    ...actual,
    getSyncService: () => Promise.resolve({ isRunning: () => syncRef.running }),
  };
});
jest.mock('@/auth/client', () => ({ authClient: {} }));

async function renderBody() {
  const body = await YouBody();
  return render(<main>{body}</main>);
}

describe('You body', () => {
  const originalFetch = global.fetch;
  beforeEach(async () => {
    dbRef.db = await createTestDb();
    loginRef.garminKey = 'configured';
    syncRef.running = false;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('lays out the sections in order under the You heading', async () => {
    await renderBody();
    expect(screen.getByRole('heading', { name: 'You' })).toBeInTheDocument();
    expect(screen.getByText('What the coach knows about you')).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Today',
      'Niggles and illness',
      'Goal',
      'Training slots',
      'Your situation',
      'Weather',
      'Data',
      'Security',
    ]);
  });

  it('asks how the user feels and marks today’s feeling as pressed', async () => {
    await youProfileRepo(dbRef.db as Db).setFeeling(localDay(new Date()), 'good');
    await renderBody();
    expect(screen.getByText('How do you feel?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Good' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('says there are no active niggles when none are recorded', async () => {
    await renderBody();
    expect(screen.getByText('None active.')).toBeInTheDocument();
  });

  it('lists each active niggle with its body area, start date and a resolve control', async () => {
    await youProfileRepo(dbRef.db as Db).addNiggle({
      label: 'Calf',
      bodyArea: 'Left',
      startedOn: '2030-03-01',
    });
    await youProfileRepo(dbRef.db as Db).addNiggle({ label: 'Cold', startedOn: '2030-03-02' });
    await renderBody();
    const list = screen.getByText('Calf · Left', { exact: false }).closest('li') as HTMLElement;
    expect(list.textContent).toBe('Calf · Left · since 2030-03-01Resolved');
    expect(within(list).getByText(/since 2030-03-01/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark Calf resolved' })).toBeInTheDocument();
    const cold = screen.getByText('Cold', { exact: false }).closest('li') as HTMLElement;
    expect(cold.textContent).toBe('Cold · since 2030-03-02Resolved');
    expect(within(cold).getByText(/since 2030-03-02/)).toBeInTheDocument();
    expect(screen.queryByText('None active.')).toBeNull();
  });

  it('says no goal is set, or shows the event, date and target', async () => {
    const { unmount } = await renderBody();
    expect(screen.getByText('No goal set.')).toBeInTheDocument();
    unmount();

    await youProfileRepo(dbRef.db as Db).setGoal({
      event: 'Half marathon',
      date: '2030-10-12',
      target: '1:45',
    });
    await renderBody();
    expect(screen.getByText('Half marathon · 2030-10-12 · 1:45')).toBeInTheDocument();
  });

  it('shows a goal without a target as event and date only', async () => {
    await youProfileRepo(dbRef.db as Db).setGoal({ event: 'Ten K', date: '2030-05-01' });
    await renderBody();
    expect(screen.getByText('Ten K · 2030-05-01')).toBeInTheDocument();
  });

  it('says there are no training slots, or lists each with its weekday, kind and time', async () => {
    const { unmount } = await renderBody();
    expect(screen.getByText('No slots yet.')).toBeInTheDocument();
    unmount();

    await youProfileRepo(dbRef.db as Db).addSlot({
      weekday: 2,
      start: '07:00',
      end: '08:30',
      kind: 'run',
    });
    await renderBody();
    expect(screen.getByText('Tue · run')).toBeInTheDocument();
    expect(screen.getByText('07:00–08:30')).toBeInTheDocument();
  });

  it('shows the saved situation text in the context box', async () => {
    await settingsRepo(dbRef.db as Db).set('you.context', 'Recovering from a cold');
    await renderBody();
    expect(screen.getByRole('heading', { name: 'Your situation' })).toBeInTheDocument();
    expect(screen.getByLabelText(/About you/)).toHaveValue('Recovering from a cold');
  });

  it('leaves the situation box empty when no context is saved', async () => {
    await renderBody();
    expect(screen.getByLabelText(/About you/)).toHaveValue('');
  });

  it('keeps the Goal and Training slots headings beside the situation section', async () => {
    await renderBody();
    expect(screen.getByRole('heading', { name: 'Goal' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Training slots' })).toBeInTheDocument();
  });

  it('says the forecast is off until a place is set', async () => {
    await renderBody();
    expect(
      screen.getByText('Off. Set a place to use the forecast in today’s options.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove location' })).toBeNull();
  });

  it('offers place search as the only way to set a location, with no manual form', async () => {
    await renderBody();
    expect(screen.getByLabelText('Search for a place')).toBeInTheDocument();
    expect(screen.queryByLabelText('Weather place name')).toBeNull();
    expect(screen.queryByLabelText('Latitude')).toBeNull();
    expect(screen.queryByLabelText('Longitude')).toBeNull();
    expect(screen.queryByText('Or enter coordinates manually')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save location' })).toBeNull();
  });

  it('names the saved place with its forecast time', async () => {
    await settingsRepo(dbRef.db as Db).set('weather.location', {
      lat: 51.5,
      lon: -0.12,
      label: 'Home',
    });
    await renderBody();
    expect(screen.getByText('Home · forecast never')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove location' })).toBeInTheDocument();
  });

  it('drops an earlier removal error once another place is saved', async () => {
    // jsdom has no Response global; the action only reads `ok`.
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as typeof fetch;
    const settings = settingsRepo(dbRef.db as Db);
    await settings.set('weather.location', { lat: 51.5, lon: -0.12, label: 'Home' });
    const { rerender } = await renderBody();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove location' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.');

    await settings.set('weather.location', { lat: 12.5, lon: -45.25, label: 'Testville' });
    const body = await YouBody();
    rerender(<main>{body}</main>);
    expect(screen.getByText('Testville · forecast never')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('drops a removal error when the place changes to a different label at the same coordinates', async () => {
    // Same coordinates, different place: the keyed button must remount so the stale alert goes.
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as typeof fetch;
    const settings = settingsRepo(dbRef.db as Db);
    await settings.set('weather.location', { lat: 51.5, lon: -0.12, label: 'Home' });
    const { rerender } = await renderBody();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove location' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.');

    await settings.set('weather.location', { lat: 51.5, lon: -0.12, label: 'Office' });
    const body = await YouBody();
    rerender(<main>{body}</main>);
    expect(screen.getByText('Office · forecast never')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows "No sync yet" with the last pull and next pull times, and a refresh control', async () => {
    await renderBody();
    expect(screen.getByText(/^No sync yet · last pull never$/)).toBeInTheDocument();
    expect(screen.getByText(/^Next pull /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh now' })).toBeInTheDocument();
  });

  it('says the Garmin key is configured with no expiry date set', async () => {
    await renderBody();
    expect(screen.getByText('Garmin key configured, expiry date not set')).toBeInTheDocument();
  });

  it('says the Garmin key is missing and asks for it on the server', async () => {
    loginRef.garminKey = 'missing';
    await renderBody();
    expect(screen.getByText('Garmin key missing (set it on the server)')).toBeInTheDocument();
    expect(screen.queryByText(/expiry date|expires in/)).toBeNull();
  });

  it('shows the key expiry date and how long is left, and fills the expiry field with it', async () => {
    await settingsRepo(dbRef.db as Db).set('garmin.keyExpiresOn', '2099-01-01');
    await renderBody();
    expect(
      screen.getByText(/Garmin key configured, expires in \d+ days \(2099-01-01\)/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Key expires on (copy it from Garmin Connect)')).toHaveValue(
      '2099-01-01'
    );
  });

  it('labels the sync state as up to date after a clean pull, and as syncing while one runs', async () => {
    const run = await syncRunRepo(dbRef.db as Db).start('manual');
    await syncRunRepo(dbRef.db as Db).finish(run.id, {});
    const { unmount } = await renderBody();
    expect(screen.getByText(/^Up to date · last pull /)).toBeInTheDocument();
    unmount();

    syncRef.running = true;
    await renderBody();
    expect(screen.getByText(/^Syncing now · last pull /)).toBeInTheDocument();
  });

  it('labels the sync state as failed after an errored pull', async () => {
    const run = await syncRunRepo(dbRef.db as Db).start('schedule');
    await syncRunRepo(dbRef.db as Db).finish(run.id, { error: 'timeout' });
    await renderBody();
    expect(screen.getByText(/^Last sync failed · last pull /)).toBeInTheDocument();
  });

  it('warns that Garmin rejected the key and pulls are backing off, after a rejected pull', async () => {
    const run = await syncRunRepo(dbRef.db as Db).start('schedule');
    await syncRunRepo(dbRef.db as Db).finish(run.id, {
      error: 'rejected',
      errorCode: 'keyInvalid',
    });
    await renderBody();
    expect(
      screen.getByText(
        'Garmin key configured, expiry date not set · rejected by Garmin, pulls backing off'
      )
    ).toBeInTheDocument();
  });

  it('does not warn about the key when no pull has been rejected', async () => {
    await renderBody();
    expect(screen.queryByText(/rejected by Garmin/)).toBeNull();
  });

  it('states the auto-lock period and the unlock methods', async () => {
    await renderBody();
    expect(screen.getByText('Unlock with Face ID, password as fallback')).toBeInTheDocument();
    expect(screen.getByText('Auto-lock after 60 min')).toBeInTheDocument();
  });

  it('closes with the informational note', async () => {
    await renderBody();
    expect(
      screen.getByText('Informational, not medical advice. Data stays on your server.')
    ).toBeInTheDocument();
  });
});
