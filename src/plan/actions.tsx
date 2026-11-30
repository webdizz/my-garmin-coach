'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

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

  const send = (body: PlanBody) => {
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
      router.refresh();
    });
  };

  return { send, pending, error };
}

const BUTTON =
  'rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-[13px] text-[var(--color-muted)] disabled:opacity-60';

/** Picks one of today's options. The server checks the id against today's list. */
export function PickOption({ id, label }: { id: string; label: string }) {
  const { send, pending, error } = usePlanAction();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        aria-label={`Pick ${label}`}
        onClick={() => {
          send({ action: 'pick', id });
        }}
        className={`${BUTTON} self-start text-[var(--color-accent)]`}
      >
        Pick
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Removes today's open pick. A matched (done) pick is refused by the server. */
export function UndoPick() {
  const { send, pending, error } = usePlanAction();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          send({ action: 'unpick' });
        }}
        className={`${BUTTON} self-start`}
      >
        Undo
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-[var(--color-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}
