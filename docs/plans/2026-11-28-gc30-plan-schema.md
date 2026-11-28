## Summary

GC-30 adds the database tables and repositories the Plan screen will read and the suggestion flow will write. Nothing is shown in the UI yet; Plan keeps its mock data until GC-16.

1. Four new tables: `plan_week`, `plan_slot`, `plan_suggestion`, `weather_forecast`. The weekly load chart needs no table: it is a query over `activity.trainingLoad` (already stored by GC-29).
2. A suggestion never changes the plan by itself (decision D11). Only `apply` edits a slot, and it does so in one transaction that also stores the slot's previous state, so `undo` can put it back.
3. `keep` marks a suggestion as declined and leaves the slot alone. `undo` returns an applied or kept suggestion to `pending`. Undo of an applied one restores the stored snapshot.
4. Weather rows store the forecast plus an `ok` flag worked out against the weather limits (mockup: no rain, 3-28 °C). The limits do not exist in the database yet, so they become a typed setting, `weather.limits`. A `needsRecheck` query lists slots whose forecast is older than 6 hours.
5. Weeks are keyed by their Monday. The repo rejects any other day.
6. You will notice nothing in the app: the work is one migration, repos, tests with synthetic data and a `docs/changes.md` entry. Fetching a real forecast is GC-15 and the apply/keep UI is GC-17.
7. Assumptions to confirm: (a) durations are stored in seconds, like `activity.durationS`; (b) `plan_slot.slotRef` points at `training_slot.id` without a database foreign key, matching the existing tables; (c) weekly load is computed in TypeScript from `activity` rows, not in SQL.

## Implementation

### Steps

1. Start the board task: `~/.pi/agent/npm/node_modules/@pi-unipi/kanboard-darwin-arm64/bin/unipi-kanboard --actor agent --project GarminConnect-4eb7b9 start GC-30`. No route is touched, so the Next.js docs are not needed. Do not read `.env`.
2. `src/db/schema.ts`, using the `id()` and `nowMs()` helpers and camelCase columns like GC-28/29. Export enum arrays (`PLAN_WEEK_STATUSES`, `SLOT_STATUSES`, `INTENSITIES`, `SUGGESTION_STATES`) next to the tables:
   - `plan_week`: `weekStart` text(10) PK (a Monday), `goalId` text(26) nullable, `status` enum `draft|active|closed` default `draft`, `summary` text nullable, `updatedAt`.
   - `plan_slot`: `id`, `weekStart`, `date`, `slotRef` text(26) nullable (a `training_slot` id), `sport` text, `sessionType` text nullable, `durationS` integer nullable, `intensity` enum `easy|moderate|hard` nullable, `status` enum `planned|done|skipped|moved` default `planned`, `activityId` text(26) nullable (an `activity` id). Indexes on `weekStart` and `date`.
   - `plan_suggestion`: `id`, `slotId`, `proposedChange` json (typed patch: `date?`, `sport?`, `sessionType?`, `durationS?`, `intensity?`), `reason` text, `metricsUsed` json (list of `{metric, value, unit, from, to}`, the same shape as the `Evidence` type in `src/metrics/types.ts`), `state` enum `pending|applied|kept` default `pending`, `previousSnapshot` json nullable (the slot row before apply), `createdAt`, `decidedAt` nullable. Index on `(slotId, state)`.
   - `weather_forecast`: `slotId` text(26) PK (one current forecast per slot), `fetchedAt`, `tempC` real nullable, `precipMm` real nullable, `precipProbPct` integer nullable, `ok` boolean nullable (null = no limits to judge against).
3. `npm run db:generate` to create `drizzle/0005_gc30_plan_tables.sql` and its snapshot. Read the SQL by eye.
4. `src/db/repos/day.ts`: add `mondayOf(day)` and `assertMonday(day, field)`, reusing `parseDay` and `DayInputError`. UTC arithmetic on the date string, no `Date.now()`.
5. `src/db/repos/plan-rules.ts` (pure, no database): `weatherOk(forecast, limits)` returns true/false/null (null when every needed field is null), `DEFAULT_WEATHER_LIMITS = {noRain: true, minC: 3, maxC: 28}`, and `isStale(fetchedAt, now, hours = 6)`. Add `weather.limits` to `SettingsMap` in `src/db/repos/settings.ts`.
6. `src/db/repos/plan.ts`: `planRepo(db)`:
   - Weeks: `upsertWeek`, `week(weekStart)`.
   - Slots: `addSlot`, `slotsForWeek`, `setSlotStatus`, `linkActivity(slotId, activityId)` (sets `done`).
   - Suggestions: `propose` (inserts `pending`, never touches the slot, validates the patch), `pending(weekStart)`, `apply(id)`, `keep(id)`, `undo(id)`.
   - Weather: `recordForecast(slotId, forecast, limits)` (upserts, computes `ok` via `weatherOk`), `forecastFor`, `needsRecheck(now)`.
   - Load: `weeklyLoad(from, to)` returns `[{weekStart, load, activities, missingLoad}]`. Activities with null load count in `missingLoad`, never as 0 (same rule as `src/metrics/load.ts`). Weeks with no activity are omitted.
7. Transaction rules (`db.transaction`, as `setGoal` does):
   - `apply`: only from `pending`. Reads the slot, writes the slot row to `previousSnapshot`, applies the patch, sets slot status to `moved` if the date changed, sets state `applied` and `decidedAt`. All or nothing.
   - `keep`: only from `pending`. Sets `kept` and `decidedAt`. Slot untouched.
   - `undo`: from `applied` or `kept`. Applied: restore the slot from `previousSnapshot`, clear it. Both: back to `pending`, clear `decidedAt`. Refuses an applied suggestion if a later applied one exists on the same slot (undo in reverse order), so a snapshot can never overwrite newer changes.
   - Wrong-state or unknown-id calls throw a `PlanStateError` that names the field and state, never the data.
8. Tests in `src/db/__tests__/plan.test.ts` and `plan-rules.test.ts`, synthetic data only (dates in 2030, as in `you-profile.test.ts`): non-Monday week rejected; propose leaves the slot unchanged; apply changes the slot and stores the snapshot; apply twice fails; undo restores the exact original row; keep leaves the slot and blocks apply; undo of kept; out-of-order undo refused; a failed apply (missing slot) leaves the suggestion `pending` (rollback); weather `ok` at each limit edge (3.0, 28.0, just outside, rain on/off, null fields); `needsRecheck` at 5h59m and 6h01m; `weeklyLoad` across a month and year boundary, a null load, an empty week.
9. Gates: add `src/db/repos/plan-rules.ts` to `mutate` in `stryker.config.mjs` (it is pure and threshold-heavy). The `src/db/` coverage floor stays as is; raise it only if the measured value allows.
10. Docs: GC-30 entry in `docs/changes.md` (tables, the D11 apply/keep/undo rules, "not wired to UI yet"); table list in `docs/architecture.md`; the tables list in the Database section of `AGENTS.md`; mark open question 8 in `docs/decisions.md` as "limits stored; source still open (GC-15)".
11. Run `npm run verify` in full and report the result. Then `unipi-kanboard ... finish GC-30 "<summary>"` (moves it to in_review; only the user moves it to done).

### Files

New: `drizzle/0005_gc30_plan_tables.sql`, `drizzle/meta/0005_snapshot.json`, `src/db/repos/plan.ts`, `src/db/repos/plan-rules.ts`, `src/db/__tests__/plan.test.ts`, `src/db/__tests__/plan-rules.test.ts`.
Edited: `src/db/schema.ts`, `drizzle/meta/_journal.json` (generated), `src/db/repos/day.ts`, `src/db/repos/settings.ts`, `stryker.config.mjs`, `docs/changes.md`, `docs/architecture.md`, `docs/decisions.md`, `AGENTS.md` (table list only).
Not touched: `src/app/`, `src/mock/`, `src/sync/`, `src/metrics/`.

### Risks

- The ticket says weather "ok flag vs weather_limit", but no limit exists anywhere. Storing it as a `settings` key keeps the schema small and needs no table; the You screen can edit it later.
- Storing `previousSnapshot` as JSON copies the slot row. If `plan_slot` gains columns later, an old snapshot lacks them. Restore only writes the columns present in the snapshot, so older snapshots stay valid.
- Knip may flag repo exports used only by tests, since no screen reads them yet. GC-29 hit the same case; follow whatever it did, and add a narrow entry only if knip fails.
- `db:check` drift: schema and migration must be generated together, or it fails.
- Mutation break is 79%. Only `plan-rules.ts` is added to `mutate`, and the edge-value tests above target its boundaries. If the transaction code is later added to `mutate`, expect more work.
- Weekly load groups by the local `activity.date`. Weeks that start before the 30-day first pull have partial load; the caller decides how to show that.

### Verification

- `npm run db:check` shows no drift after `0005` is generated.
- `npm run test:ci` passes with the `src/db/` coverage floor held.
- `npm run arch` passes (`src/db` imports nothing from `app`, `sync` or `auth`).
- `npm run knip`, `lint`, `typecheck`, `format:check` pass.
- `npm run verify` passes end to end, including mutation at the 79% break. Report the result before claiming done.

### Open questions

None blocking. The three assumptions in Summary item 7 are the defaults; say if any should differ.
