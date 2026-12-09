import { Suspense } from 'react';
import { YouBody } from './you-body';

export const metadata = { title: 'You · Baseline' };

/** Request-time data sits behind Suspense so the route can be prerendered as a shell. */
export default function YouPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[var(--color-bg)]" />}>
      <YouBody />
    </Suspense>
  );
}
