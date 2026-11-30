import { Suspense } from 'react';
import { Screen } from '@/components/mock-ui';
import { PlanBody } from './plan-body';

export const metadata = { title: 'Plan · Baseline' };

/**
 * Plan screen. The shell prerenders; the week and day come from the URL inside the Suspense child.
 * Read-only (GC-41): today's options with Pick/Undo, and the week of real activities. The header is
 * rendered by PlanBody because it depends on the stored goal.
 */
export default function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[]; day?: string | string[] }>;
}) {
  return (
    <Screen>
      <Suspense fallback={null}>
        <PlanBody searchParams={searchParams} />
      </Suspense>
    </Screen>
  );
}
