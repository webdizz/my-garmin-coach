'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { FEELINGS } from './format';
import { CONTEXT_MAX_LENGTH } from '@/you/context-limits';
import type { Place } from '@/weather/input';

type Post = { action: string } & Record<string, unknown>;

/** POSTs one action to /api/you, then refreshes the server-rendered screen. Returns an error message or null. */
function useYouAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const send = (body: Post) => {
    start(async () => {
      const res = await fetch('/api/you', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError('Could not save. Try again.');
        return;
      }
      setError(null);
      router.refresh();
    });
  };
  return { send, pending, error };
}

const LABEL: Record<(typeof FEELINGS)[number], string> = {
  rough: 'Rough',
  tired: 'Tired',
  ok: 'OK',
  good: 'Good',
  great: 'Great',
};

/** Pills for today's feeling. Tapping one saves it for today. */
export function FeelingPills({ current }: { current: string | null }) {
  const { send, pending, error } = useYouAction();
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Feeling today">
        {FEELINGS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={current === f}
            disabled={pending}
            onClick={() => {
              send({ action: 'feeling', feeling: f });
            }}
            className="btn rounded-full"
          >
            {LABEL[f]}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Add-niggle form: label, optional body area. Severity defaults to 1 on the server. */
export function AddNiggle() {
  const { send, pending, error } = useYouAction();
  const [label, setLabel] = useState('');
  const [bodyArea, setBodyArea] = useState('');
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        send({ action: 'addNiggle', label, bodyArea: bodyArea || undefined });
        setLabel('');
        setBodyArea('');
      }}
    >
      <label className="text-[12px] text-[var(--color-muted)]">
        Niggle or illness
        <input
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
          }}
          maxLength={120}
          required
          className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]"
        />
      </label>
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        + Add
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </form>
  );
}

/** Button that marks a niggle resolved today. */
export function ResolveNiggle({ id, label }: { id: string; label: string }) {
  const { send, pending } = useYouAction();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Mark ${label} resolved`}
      onClick={() => {
        send({ action: 'resolveNiggle', id });
      }}
      className="btn btn-primary rounded-full py-1 text-[12px]"
    >
      Resolved
    </button>
  );
}

/** Refresh-now button. Calls the existing sync endpoint, then re-renders the freshness line. */
export function RefreshNow() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          start(async () => {
            const res = await fetch('/api/sync', { method: 'POST' });
            if (!res.ok && res.status !== 409) {
              setError('Could not start a refresh.');
              return;
            }
            setError(null);
            router.refresh();
          });
        }}
        className="btn btn-primary"
      >
        {pending ? 'Refreshing…' : 'Refresh now'}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}

const SEARCH_MIN = 2;
const SEARCH_DEBOUNCE_MS = 300;

/** The matches for a place search, or a note when there are none. */
function PlaceResults({
  places,
  disabled,
  onPick,
}: {
  places: Place[];
  disabled: boolean;
  onPick: (p: Place) => void;
}) {
  if (places.length === 0) {
    return <p className="text-[13px] text-[var(--color-muted)]">No places found</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {places.map((p, i) => (
        <li key={`${i}|${p.label}|${p.lat}|${p.lon}`}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onPick(p);
            }}
            className="btn w-full p-2 text-left font-normal"
          >
            <span className="block text-[var(--color-text)]">{p.label}</span>
            <span className="block text-[12px] text-[var(--color-muted)]">
              {p.region}
              {p.region ? ' · ' : ''}
              {p.lat}, {p.lon}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Search places by name and save the tapped one as the weather location. Coordinates are shown but never logged. */
export function PlaceSearch() {
  const { send, pending, error } = useYouAction();
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const term = query.trim();
  const active = term.length >= SEARCH_MIN;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch('/api/you/places', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: term }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error('search failed');
          const data = (await res.json()) as { places: Place[] };
          setSearchError(null);
          setPlaces(data.places);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setPlaces(null);
          setSearchError('Could not search places. Try again.');
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, term]);

  const shown = active ? places : null;
  return (
    <div className="flex flex-col gap-2">
      <label className="text-[12px] text-[var(--color-muted)]">
        Search for a place
        <input
          type="search"
          value={query}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            // A new term retires the old matches and any failed search, so neither stays tappable or
            // visible. Whitespace-only edits keep the term, so they keep the results.
            if (next.trim() !== term) {
              setPlaces(null);
              setSearchError(null);
            }
          }}
          maxLength={80}
          className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]"
        />
      </label>
      {shown && (
        <PlaceResults
          places={shown}
          disabled={pending}
          onPick={(p) => {
            send({
              action: 'setWeatherLocation',
              location: { label: p.label, lat: p.lat, lon: p.lon },
            });
            setPlaces(null);
            setQuery('');
          }}
        />
      )}
      {(searchError ?? error) && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {searchError ?? error}
        </p>
      )}
    </div>
  );
}

/** Clears the saved weather location, which turns the forecast off. */
export function RemoveLocation() {
  const { send, pending, error } = useYouAction();
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          send({ action: 'setWeatherLocation', location: null });
        }}
        className="btn btn-primary"
      >
        Remove location
      </button>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Free-text context for the assistant. Saved as typed; the server trims and caps it. */
export function ContextForm({ current }: { current: string | null }) {
  const { send, pending, error } = useYouAction();
  const [value, setValue] = useState(current ?? '');
  const [synced, setSynced] = useState(current);
  // Adopt a new saved value during render (the screen refreshed with it), not in an effect.
  if (current !== synced) {
    setSynced(current);
    setValue(current ?? '');
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send({ action: 'setContext', context: value });
      }}
    >
      <label className="text-[12px] text-[var(--color-muted)]">
        About you (context for the assistant)
        {/* maxLength counts raw characters; the server caps after trimming, so spaces at the ends
            count here but not there. The server never rejects what this box allows. */}
        <textarea
          maxLength={CONTEXT_MAX_LENGTH}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
          rows={4}
          className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]"
        />
      </label>
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        Save context
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </form>
  );
}

/** Saves the Garmin key expiry date (YYYY-MM-DD). Empty input clears it. */
export function KeyExpiryForm({ current }: { current: string | null }) {
  const { send, pending, error } = useYouAction();
  const [value, setValue] = useState(current ?? '');
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send({ action: 'setKeyExpiry', expiresOn: value === '' ? null : value });
      }}
    >
      <label className="text-[12px] text-[var(--color-muted)]">
        Key expires on (copy it from Garmin Connect)
        <input
          type="date"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
          className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]"
        />
      </label>
      <button type="submit" disabled={pending} className="btn btn-primary self-start">
        Save expiry
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </form>
  );
}

const FIELD =
  'mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]';

/** Sets, replaces or clears the training goal (event and date). */
export function GoalForm({ current }: { current: { event: string; date: string } | null }) {
  const { send, pending, error } = useYouAction();
  const [event, setEvent] = useState(current?.event ?? '');
  const [day, setDay] = useState(current?.date ?? '');
  const key = current ? `${current.event}|${current.date}` : '';
  const [synced, setSynced] = useState(key);
  // Adopt the saved goal during render when the screen refreshed with a new one.
  if (key !== synced) {
    setSynced(key);
    setEvent(current?.event ?? '');
    setDay(current?.date ?? '');
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        send({ action: 'setGoal', event, date: day });
      }}
    >
      {current ? (
        <p className="text-[14px]">
          {current.event} · {current.date}
        </p>
      ) : (
        <p className="text-[13px] text-[var(--color-muted)]">No goal set.</p>
      )}
      <label className="text-[12px] text-[var(--color-muted)]">
        Event
        <input
          required
          maxLength={120}
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
          }}
          className={FIELD}
        />
      </label>
      <label className="text-[12px] text-[var(--color-muted)]">
        Date
        <input
          required
          type="date"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
          }}
          className={FIELD}
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          Save goal
        </button>
        {current && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              send({ action: 'clearGoal' });
            }}
            className="btn"
          >
            Clear goal
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </form>
  );
}
