import { connection } from 'next/server';
import { Suspense } from 'react';
import { LockControls } from '@/components/lock-controls';
import { getDb } from '@/db';
import { getSyncService } from '@/sync';
import { getTodayState } from '@/today/state';
import HomeKeyStatus from './home-key-status';
import { TodayBody } from './today-body';

export const metadata = { title: 'Today · Garmin Coach' };

async function TodayContent() {
  // Request-time: the day, sync times and readiness inputs change per request, so never prerender this.
  await connection();
  const [db, service] = await Promise.all([getDb(), getSyncService()]);
  const state = await getTodayState(db, { running: service.isRunning() });

  return (
    <TodayBody
      state={state}
      banner={
        <Suspense fallback={null}>
          <HomeKeyStatus />
        </Suspense>
      }
      footer={
        <div>
          <LockControls />
        </div>
      }
    />
  );
}

/** Today tab (GC-14). Reads stored data at request time; the data is never prerendered. */
export default function Home() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[var(--color-bg)]" />}>
      <TodayContent />
    </Suspense>
  );
}
