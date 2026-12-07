import Link from 'next/link';
import { TRENDS_RANGES, pickRange } from '@/trends/ranges';

/** Segmented control that switches the Trends range via ?range=<key>. Server-rendered, no client state. */
export function RangeControl({ active }: { active: string }) {
  const current = pickRange(active).key;
  return (
    <nav aria-label="Range" className="flex gap-1 rounded-lg bg-[var(--color-surface-1)] p-1">
      {TRENDS_RANGES.map((r) => {
        const isActive = r.key === current;
        return (
          <Link
            key={r.key}
            href={`/trends?range=${r.key}`}
            aria-current={isActive ? 'page' : undefined}
            className={`flex-1 rounded-md py-1.5 text-center text-[13px] font-semibold ${
              isActive
                ? 'bg-[var(--color-surface-2)] text-[var(--color-accent)]'
                : 'text-[var(--color-muted)]'
            }`}
          >
            {r.label}
          </Link>
        );
      })}
    </nav>
  );
}
