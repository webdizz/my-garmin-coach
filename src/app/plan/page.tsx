import { Suspense } from 'react';
import { Screen, ScreenHeader, SampleNote, Tag } from '@/components/mock-ui';
import { PLAN } from '@/mock/screens';
import { PlanBody } from './plan-body';

export const metadata = { title: 'Plan · Garmin Coach' };

/** Synchronous shell so the page prerenders. The day from the URL is read inside the Suspense child. */
export default function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  return (
    <Screen>
      <ScreenHeader
        kicker={PLAN.subtitle}
        title="Plan"
        tag={<Tag tone="neutral">{PLAN.tag}</Tag>}
      />
      <Suspense fallback={null}>
        <PlanBody searchParams={searchParams} />
      </Suspense>
      <SampleNote />
    </Screen>
  );
}
