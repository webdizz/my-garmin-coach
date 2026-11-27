import type { ReactNode } from 'react';
import type { Tone } from '@/mock/screens';

/** Shared card and status chrome for the mock screens (GC-33). */

export const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-[var(--color-ok)]',
  warn: 'text-[var(--color-warn)]',
  bad: 'text-[var(--color-bad)]',
  accent: 'text-[var(--color-accent)]',
  neutral: 'text-[var(--color-muted)]',
};

const TONE_TAG: Record<Tone, string> = {
  ok: 'border-[var(--border-ok)] text-[var(--color-ok)]',
  warn: 'border-[var(--border-warn)] text-[var(--color-warn)]',
  bad: 'border-[var(--color-bad)] text-[var(--color-bad)]',
  accent: 'border-[var(--border-accent)] text-[var(--color-accent)]',
  neutral: 'border-[var(--color-line)] text-[var(--color-muted)]',
};

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-1)] p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide ${TONE_TAG[tone]}`}
    >
      {children}
    </span>
  );
}

/** Marks a screen as mock content, so nobody mistakes it for real Garmin data. */
export function SampleNote() {
  return (
    <p className="text-center text-[11px] text-[var(--color-dimmed)]">
      Sample data · not from Garmin yet
    </p>
  );
}

export function ScreenHeader({
  kicker,
  title,
  tag,
}: {
  kicker: string;
  title: string;
  tag?: ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div>
        <p className="text-[12px] text-[var(--color-muted)]">{kicker}</p>
        <h1 className="text-[28px] font-semibold">{title}</h1>
      </div>
      {tag}
    </header>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col gap-5 bg-[var(--color-bg)] px-5 pt-[max(1.75rem,env(safe-area-inset-top))] pb-6 text-[var(--color-text)]">
      {children}
    </main>
  );
}
