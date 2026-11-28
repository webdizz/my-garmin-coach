/**
 * Rebuilds typed health tables (GC-29) from stored raw payloads.
 * Run: `npm run project -- --days 30`, or `--from 2030-01-01 --to 2030-01-31`.
 * Idempotent: re-running overwrites the same rows. Prints counts only, never payloads.
 *
 * Uses createDb directly, not getDb(): getDb imports `server-only`, which throws outside Next.js.
 */
import { createDb } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { projectRange, dayRange } from '../src/project';

const MAX_SPAN_DAYS = 366;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function localDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** `--from`/`--to` win; otherwise the last `--days` days ending on `--to` (default today). */
function resolveRange(): { from: string; to: string } {
  const to = arg('--to') ?? localDay(new Date());
  if (arg('--from')) return { from: arg('--from') as string, to };
  const days = Number(arg('--days') ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > MAX_SPAN_DAYS) {
    throw new Error(`--days must be an integer from 1 to ${MAX_SPAN_DAYS}`);
  }
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(end)) throw new Error('--to must be YYYY-MM-DD');
  const from = new Date(end - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

async function main() {
  const { from, to } = resolveRange();
  if (dayRange(from, to).length > MAX_SPAN_DAYS) {
    throw new Error(`range is longer than ${MAX_SPAN_DAYS} days`);
  }
  const db = await createDb(
    process.env.DATABASE_URL ?? 'file:./data/app.db',
    process.env.DATABASE_AUTH_TOKEN
  );
  await runMigrations(db);
  const result = await projectRange(db, from, to);
  console.log(
    `Projected ${from} to ${to}: ${result.written} rows, ${result.skipped} activities skipped, ${result.failedDays} days failed.`
  );
  if (result.failedDays > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : 'projection failed');
  process.exit(1);
});
