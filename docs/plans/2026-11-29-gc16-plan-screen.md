## Summary

GC-16 replaces the Plan screen's mock data with the real week plan from the database, and lets you add, edit and delete training sessions.

1. The Plan screen shows a real Mon–Sun strip for the selected week, with prev/next week arrows (default: this week).
2. The selected day's card lists its sessions (sport, type, minutes, intensity, status) with Add, Edit and Delete in an inline form. Moving a session is just editing its day.
3. "Week load" shows planned minutes per day and the real easy/hard split against the 80/20 target. Empty weeks show an empty state, not sample numbers.
4. Header shows the active goal (from You) and the week's date range. The invented "week 3 of 8" text goes.
5. Pending coach suggestions are listed read-only; Apply/Keep stay for GC-17. A forecast badge appears only if a forecast already exists (real weather is GC-15).
6. Needs two small repo additions (update and delete a slot), plus one write endpoint for the Plan screen, guarded like the existing You endpoint. No schema change, no migration.
7. Risk: a session moved to another week must also change its week; the plan handles this, and edits to done sessions are refused.

## Implementation

### Steps

1. Repo (`src/db/repos/plan.ts`): add `updateSlot(id, patch)` (fields: date, sport, sessionType, durationS, intensity; reuse existing validators; recompute `weekStart = mondayOf(date)` when date changes; refuse `done` slots with `PlanStateError`) and `deleteSlot(id)` (returns found boolean; also delete its `weather_forecast` row; leave pending suggestions' slot reference—delete them too in the same transaction to avoid orphans). Add `weekStart` auto-creation: `upsertWeek` is called by the endpoint before `addSlot`.
2. Pure helpers in `src/plan/` (new): `week.ts` (`parseWeek(raw, now)` → Monday, default current week via `localDay`/`mondayOf`; prev/next; day labels), `state.ts` (`getPlanState(db, {week, day, now})` → week days with sessions, total minutes, easy/hard split, goal, pending suggestions, forecast per slot), `format.ts` (minutes, tone, `hardSharePercent` on real slots; moderate counts as easy). `import 'server-only'` in state like `src/today/state.ts`.
3. API `src/app/api/plan/route.ts`: POST dispatched on `action` (`addSlot`, `updateSlot`, `deleteSlot`), copying the guard order from `/api/you` (requireSession → cross-site origin check → validation). Map `PlanInputError`/`DayInputError` → 400 naming field only, `PlanStateError` → 404/409. Never log bodies. Durations accepted in minutes from the UI, converted to seconds in the route.
4. Client component `src/plan/actions.tsx` (`'use client'`, imports no db/garmin): inline sheet form (sport, session type, minutes, intensity, day within week) for add/edit, Delete with confirm, same `useTransition` + `router.refresh()` pattern as `src/you/actions.tsx`; error text via `role="alert"`.
5. Rewrite `src/app/plan/plan-body.tsx` to render from `PlanState`: week strip as links (`?week=&day=`), arrows for prev/next, selected-day card, read-only pending suggestions (with reason and cited metrics, no buttons), week load `BarChart` from real minutes, empty states. Keep `page.tsx` a synchronous shell with Suspense; drop `PLAN` mock and `SampleNote` from this screen; header from goal (`youProfileRepo` active goal) + week range. Ask button stays disabled.
6. Remove `PLAN`, `PlanDay`, `hardSharePercent` from `src/mock/screens.ts` if unused elsewhere (knip); move logic to `src/plan/format.ts`.
7. Docs: add GC-16 entry to `docs/changes.md` (gotchas: moves change week; moderate counted easy; done slots immutable); update AGENTS.md structure only if a new top-level dir is warranted (`src/plan/`).
8. Before editing: `start GC-16` on the board; `finish GC-16 --comment` after verify.

### Files

- Edit: `src/db/repos/plan.ts`, `src/app/plan/page.tsx`, `src/app/plan/plan-body.tsx`, `src/mock/screens.ts`, `docs/changes.md`, existing plan page tests.
- New: `src/plan/{week,state,format,actions}.ts(x)`, `src/app/api/plan/route.ts`, tests beside each (`src/plan/__tests__`, `src/app/api/plan/__tests__`, repo tests where existing plan repo tests live).
- Check `.dependency-cruiser.cjs` / ESLint client-import rules allow `src/plan` as designed (client file must not import `@/db`).

### Risks

- Moving a session across a week boundary: must update `weekStart` and ensure the target week exists; test it.
- Pending suggestions/forecasts keyed to a deleted slot: cascade manually (no FKs).
- Week/day from URL is user input: invalid values fall back to the current week, never throw.
- Timezones: use the same local-day helper as Today; week key is always a Monday.
- Mutation testing (Stryker, break 79%) is strict on new pure helpers; keep them small with boundary tests.
- Next.js here has breaking changes: read the relevant `node_modules/next/dist/docs/` route-handler/searchParams guide before coding.
- Coverage thresholds and knip (unused mock exports) can fail verify.

### Verification

- Unit: repo `updateSlot`/`deleteSlot` (validation, done refusal, week move, cascade), week math (Sunday/Monday edges, DST), load/split with null durations, state builder with in-memory `createTestDb()`.
- Route tests: 401 without session, 403 cross-site, 400 per bad field, success paths.
- Component tests: strip, empty week, add/edit/delete flows with mocked fetch, read-only suggestions, no mock text left.
- Manual in dev server: add, edit, move to next week, delete; reload persistence.
- `npm run verify` must pass in full (format, lint, typecheck, test:ci, knip, arch, db:check, secrets, mutation); report result.

### Open questions

None
