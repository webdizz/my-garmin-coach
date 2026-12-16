# GC-60 Overnight body battery tile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show body battery at wake and the overnight gain on Today's Overnight section.

**Architecture:** At projection time, read the body-battery level curve (today's and the previous day's `body_battery` payloads) at the sleep window from the sleep payload. Store the level at sleep start and at wake on `sleep_night`. `getTodayState` exposes them, and `TodayBody` renders a tile.

**Tech Stack:** Next.js, TypeScript, Drizzle + libsql, Jest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-overnight-timing-battery-design.md`

**Depends on:** GC-59 landed (tile order and the `sleep_night` migration sequence).

## Global Constraints

- New columns need a matching migration. Generate with `npx drizzle-kit generate --name gc60_overnight_battery`.
- Do not use `daily_metric.bodyBatteryCharged` for this tile: it includes daytime charging.
- Synthetic test data only.
- Definition of done: `npm run verify` passes, mutation ≥ 82.5%.

## Review Focus

- Bedtime before midnight: the start level comes from the **previous** day's payload. Test in Task 1.
- No reading within 90 min of sleep start or wake: that side is null, and so is the gain. The wake level still shows when only the start is missing. Tests in Task 1 and Task 2.
- Readings with a null or non-numeric level (Garmin sends gaps): skipped, never picked. Test in Task 1.
- Previous day's raw payload missing: no failed day, and the start level is null unless today's payload covers it. Test in Task 1.
- A negative gain (stress or alcohol nights) renders as `▼ 5 overnight`, not `+-5`. Test in Task 3.

---

### Task 1: `parseOvernightBattery` and projection

**Files:**

- Modify: `src/db/schema.ts` (`sleepNight`), `src/project/parse.ts`, `src/project/index.ts` (`projectOneDay`)
- Create: `drizzle/0014_gc60_overnight_battery.sql` (+ journal/snapshot)
- Test: `src/project/__tests__/parse.test.ts`, `src/project/__tests__/project.test.ts`

**Interfaces:**

- Produces:
  - `parseOvernightBattery(sleep: unknown, batteryToday: unknown, batteryPrev: unknown): { bodyBatteryAtSleep: number | null; bodyBatteryAtWake: number | null } | null`. Returns null when the sleep payload has no numeric `sleepStartTimestampGMT` and `sleepEndTimestampGMT`.
  - `sleep_night.bodyBatteryAtSleep: integer | null`, `sleep_night.bodyBatteryAtWake: integer | null`.
  - `BATTERY_MATCH_WINDOW_MS = 5_400_000` (90 min), exported from `parse.ts`.

- [ ] **Step 1: Failing tests** (`parse.test.ts`). Build payloads as `{ bodyBatteryValuesArray: [[ms, level], …] }` and the sleep payload as `{ sleepStartTimestampGMT, sleepEndTimestampGMT }`:
  - Sleep 00:38–06:56 with today `[[00:18,34],[02:21,59],[06:48,98]]`: expect `{ bodyBatteryAtSleep: 34, bodyBatteryAtWake: 98 }`.
  - Sleep 23:12 (previous day) to 06:50 with prev `[[20:42,12],[23:12,7]]` and today `[[00:00,5],[06:51,60]]`: expect `{ 7, 60 }`.
  - Nearest wins: start 01:00 with readings at 00:10 and 01:20 picks 01:20. On a tie, the earlier one wins.
  - Exactly 90 min away matches; 90 min + 1 ms does not (null).
  - `[t, null]` and `[t, '--']` entries are skipped.
  - Missing or `undefined` battery payloads mean null levels. Sleep without GMT timestamps returns `null`.
    In `project.test.ts`: `it('stores overnight body battery from both days (GC-60)')` seeds `sleep` and `body_battery` for day D and `body_battery` for D-1, then asserts the row. Also `it('projects overnight battery without the previous day payload (GC-60)')`, which expects no failed day.
- [ ] **Step 2: Run** `npx jest src/project`. Expected: FAIL.
- [ ] **Step 3: Implement.** Merge both arrays and keep entries where both values are finite numbers. For each target time, pick the entry with the smallest `|t - target|` within `BATTERY_MATCH_WINDOW_MS`; on a tie, the smaller `t`. Add the two columns and generate the migration. In `projectOneDay`, compute the previous day with the `Date.parse(...) - 86_400_000` idiom from `dayRange`, fetch `body_battery` for both days, and merge the result into the existing sleep patch before the `sleepNightRepo` upsert (only when `sleepPatch` is non-null).
- [ ] **Step 4: Run** `npx jest src/project && npm run db:check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(project): gc-60 overnight body battery levels`

### Task 2: `battery` tile state

**Files:**

- Modify: `src/today/state.ts`
- Test: `src/today/__tests__/state.test.ts`

**Interfaces:**

- Consumes: `SleepNightRow.bodyBatteryAtSleep`, `bodyBatteryAtWake` (Task 1).
- Produces: `TodayState['tiles']['battery']: { wake: number | null; gain: number | null }`, where `gain = wake - atSleep` when both are present.

- [ ] **Step 1: Failing tests.** `it('battery tile: level at wake and overnight gain')`: today's row has `{ bodyBatteryAtSleep: 34, bodyBatteryAtWake: 98 }`, so expect `{ wake: 98, gain: 64 }`. Only the wake level present gives `{ wake: 98, gain: null }`. Add `{ wake: null, gain: null }` to the empty-database test.
- [ ] **Step 2: Run** `npx jest src/today`. Expected: FAIL.
- [ ] **Step 3: Implement** in `getTodayState` from `sleepToday`.
- [ ] **Step 4: Run** `npx jest src/today`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(today): gc-60 body battery tile state`

### Task 3: Render the tile

**Files:**

- Modify: `src/app/today-body.tsx`, `docs/changes.md`
- Test: `src/app/__tests__/today-body.test.tsx`, `src/app/__tests__/today-body-states.test.tsx` (add `battery` to the fixtures)

- [ ] **Step 1: Failing tests.** `{ wake: 98, gain: 64 }` renders `Body battery`, `98`, the unit `at wake`, and `▲ 64 overnight`. `{ wake: 80, gain: -5 }` renders `▼ 5 overnight`. `{ wake: 98, gain: null }` renders `level at wake`. All null renders `—` and `No body battery for last night yet`.
- [ ] **Step 2: Run** `npx jest src/app`. Expected: FAIL.
- [ ] **Step 3: Implement** `<Tile label="Body battery">` between Sleep timing and VO₂max. The detail is `formatDelta(gain, 'overnight')`, falling back to `level at wake`. The tone is `'neutral'` (spec: no thresholds).
- [ ] **Step 4: Add `docs/changes.md` entry** `## GC-60: Overnight body battery on Today`. Added: the two columns, `parseOvernightBattery`, the 90-min match window, and the tile. Gotchas: this is not `bodyBatteryCharged`; the start level for a pre-midnight bedtime comes from the previous day's payload; readings are sparse, so a gap can null one side; run `npm run project` over older dates to backfill.
- [ ] **Step 5: Run** `npm run verify`. Expected: all stages pass, mutation ≥ 82.5%.
- [ ] **Step 6: Commit** `feat(today): gc-60 overnight body battery tile`
