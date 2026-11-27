import { Suspense } from 'react';
import { Screen, ScreenHeader, SampleNote } from '@/components/mock-ui';
import { TrendsBody } from './trends-body';

export const metadata = { title: 'Trends · Garmin Coach' };

/** Synchronous shell so the page prerenders. The range from the URL is read inside the Suspense child. */
export default function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  return (
    <Screen>
      <ScreenHeader kicker="Computed from synced data" title="Trends" />
      <Suspense fallback={null}>
        <TrendsBody searchParams={searchParams} />
      </Suspense>
      <SampleNote />
    </Screen>
  );
}
