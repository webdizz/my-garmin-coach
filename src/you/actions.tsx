'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { FEELINGS } from './format';
import { locationFromFields, type Place } from '@/weather/input';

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
            className={`rounded-full border px-3 py-1.5 text-[13px] ${
              current === f
                ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                : 'border-[var(--color-line)] text-[var(--color-muted)]'
            }`}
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
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)]"
      >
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
      className="rounded-full border border-[var(--color-line)] px-3 py-1 text-[12px] text-[var(--color-muted)]"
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
        className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)] disabled:opacity-60"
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
      {places.map((p) => (
        <li key={`${p.label}|${p.lat}|${p.lon}`}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onPick(p);
            }}
            className="w-full rounded-lg border border-[var(--color-line)] p-2 text-left text-[13px]"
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
            setQuery(e.target.value);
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
        className="rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)]"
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

/** Location for the weather forecast (GC-15). Empty fields clear it. Coordinates are personal data: never echoed. */
export function WeatherLocationForm({
  current,
}: {
  current: { label: string; lat: number; lon: number } | null;
}) {
  const { send, pending, error } = useYouAction();
  const [label, setLabel] = useState(current?.label ?? '');
  const [lat, setLat] = useState(current ? String(current.lat) : '');
  const [lon, setLon] = useState(current ? String(current.lon) : '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const field =
    'mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]';
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = locationFromFields({ label, lat, lon });
        if (!parsed.ok) {
          setFieldError(parsed.error);
          return;
        }
        setFieldError(null);
        send({ action: 'setWeatherLocation', location: parsed.location });
      }}
    >
      <label className="text-[12px] text-[var(--color-muted)]">
        Weather place name
        <input
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
          }}
          maxLength={60}
          className={field}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[12px] text-[var(--color-muted)]">
          Latitude
          <input
            inputMode="decimal"
            value={lat}
            onChange={(e) => {
              setLat(e.target.value);
            }}
            className={field}
          />
        </label>
        <label className="text-[12px] text-[var(--color-muted)]">
          Longitude
          <input
            inputMode="decimal"
            value={lon}
            onChange={(e) => {
              setLon(e.target.value);
            }}
            className={field}
          />
        </label>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)]"
      >
        Save location
      </button>
      {(fieldError ?? error) && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {fieldError ?? error}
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
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)]"
      >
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
