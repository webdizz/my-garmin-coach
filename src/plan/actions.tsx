'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  INTENSITY_LABEL,
  INTENSITY_OPTIONS,
  parseFormIntensity,
  type FormIntensity,
} from './format';

type PlanBody = Record<string, unknown> & { action: string };

/** The server's refusal message when it sent one; otherwise a generic line. Never shows raw bodies. */
async function refusalMessage(res: Response): Promise<string> {
  const fallback = 'Could not save. Try again.';
  try {
    const data = (await res.json()) as { error?: unknown };
    return typeof data.error === 'string' ? data.error : fallback;
  } catch {
    return fallback;
  }
}

/** POSTs one action to /api/plan, then refreshes the server-rendered screen. Returns an error message or null. */
function usePlanAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const send = (body: PlanBody, onDone?: () => void) => {
    start(async () => {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await refusalMessage(res));
        return;
      }
      setError(null);
      onDone?.();
      router.refresh();
    });
  };

  return { send, pending, error };
}

const FIELD =
  'mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-1)] p-2 text-[14px] text-[var(--color-text)]';
const BUTTON =
  'rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)] disabled:opacity-60';

export interface SessionValues {
  date: string;
  sport: string;
  sessionType: string;
  minutes: string;
  intensity: FormIntensity;
}

/** Inline form for a session: add (weekStart given) or edit (id given). Empty optional fields are cleared. */
export function SessionSheet({
  mode,
  weekStart,
  id,
  initial,
}: {
  mode: 'add' | 'edit';
  weekStart: string;
  id?: string;
  initial: SessionValues;
}) {
  const { send, pending, error } = usePlanAction();
  const [values, setValues] = useState<SessionValues>(initial);
  const set = <K extends keyof SessionValues>(key: K, value: SessionValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
  };

  const payload = (): PlanBody => {
    const minutes = values.minutes.trim() === '' ? null : Number(values.minutes);
    const common = {
      date: values.date,
      sport: values.sport.trim(),
      sessionType: values.sessionType.trim() === '' ? null : values.sessionType.trim(),
      minutes,
      intensity: values.intensity === '' ? null : values.intensity,
    };
    return mode === 'add'
      ? { action: 'addSlot', weekStart, ...common }
      : { action: 'updateSlot', id, ...common };
  };

  return (
    <form
      className="mt-3 flex flex-col gap-2 rounded-lg border border-[var(--color-line)] p-3"
      aria-label={mode === 'add' ? 'Add session' : 'Edit session'}
      onSubmit={(e) => {
        e.preventDefault();
        if (values.sport.trim() === '') return;
        send(payload(), () => {
          setValues(initial);
        });
      }}
    >
      <label className="text-[12px] text-[var(--color-muted)]">
        Sport
        <input
          value={values.sport}
          onChange={(e) => {
            set('sport', e.target.value);
          }}
          maxLength={120}
          required
          className={FIELD}
        />
      </label>
      <label className="text-[12px] text-[var(--color-muted)]">
        Session (optional)
        <input
          value={values.sessionType}
          onChange={(e) => {
            set('sessionType', e.target.value);
          }}
          maxLength={120}
          className={FIELD}
        />
      </label>
      <label className="text-[12px] text-[var(--color-muted)]">
        Minutes (optional)
        <input
          type="number"
          min={0}
          step={1}
          value={values.minutes}
          onChange={(e) => {
            set('minutes', e.target.value);
          }}
          className={FIELD}
        />
      </label>
      <label className="text-[12px] text-[var(--color-muted)]">
        Intensity
        <select
          value={values.intensity}
          onChange={(e) => {
            set('intensity', parseFormIntensity(e.target.value));
          }}
          className={FIELD}
        >
          <option value="">Not set</option>
          {INTENSITY_OPTIONS.map((i) => (
            <option key={i} value={i}>
              {INTENSITY_LABEL[i]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-[12px] text-[var(--color-muted)]">
        Day
        <input
          type="date"
          value={values.date}
          onChange={(e) => {
            set('date', e.target.value);
          }}
          required
          className={FIELD}
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${BUTTON} text-[var(--color-accent)]`}>
          {mode === 'add' ? 'Add session' : 'Save session'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={(e) => {
            // Edit forms sit inside a <details>; closing it hides the form. Add forms just reset.
            const details = e.currentTarget.closest('details');
            if (details) details.open = false;
            setValues(initial);
          }}
          className={BUTTON}
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </form>
  );
}

/** Deletes a planned session after a confirm step. Done sessions are refused by the server. */
export function DeleteSession({ id, label }: { id: string; label: string }) {
  const { send, pending, error } = usePlanAction();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        aria-label={`Delete ${label}`}
        onClick={() => {
          if (window.confirm(`Delete ${label}?`)) send({ action: 'deleteSlot', id });
        }}
        className={`${BUTTON} self-start`}
      >
        Delete
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}
