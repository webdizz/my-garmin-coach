# GC-59 Sleep timing tile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show last night's bedtime and wake time on Today's Overnight section, with bedtime compared to the usual.

**Architecture:** Project `sleepStartTimestampLocal`/`sleepEndTimestampLocal` from the raw sleep payload into two new `sleep_night` columns. `getTodayState` builds a `sleepTiming` tile from today's row and the previous 7 nights. `TodayBody` renders it as a new tile.

**Tech Stack:** Next.js, TypeScript, Drizzle + libsql, Jest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-overnight-timing-battery-design.md`

## Global Constraints

- New columns need a matching migration (`npm run db:check`). Generate with `npx drizzle-kit generate --name gc59_sleep_timing`.
- Synthetic test data only (no real health data in fixtures).
- `src/today/format.ts` stays free of `db`/`garmin` imports.
- Definition of done: `npm run verify` passes, mutation ≥ 82.5%.

## Review Focus

- A bedtime before midnight (23:40) vs usual after midnight (00:20): delta must be −40 min, not +23h20. Test in Task 2.
- Fewer than 4 of the previous 7 nights with a start time: no delta, and the tile still shows times. Test in Task 2.
- Today's row exists but has no timestamps (rows projected before this change): tile shows "—" and the empty copy. Test in Task 3.
- A payload whose timestamps are missing, non-numeric or `--`: null, not a failed day. Test in Task 1.
- Wake shown is the wake of the night filed under today, never yesterday's. Covered by the Task 2 seed (yesterday differs).

---

### Task 1: Project sleep start/end (local)

**Files:**

- Modify: `src/db/schema.ts` (`sleepNight`), `src/project/parse.ts` (`SleepPatch`, `parseSleep`)
- Create: `drizzle/0013_gc59_sleep_timing.sql` (+ journal/snapshot via drizzle-kit)
- Test: `src/project/__tests__/parse.test.ts`, `src/project/__tests__/project.test.ts`

**Interfaces:**

- Produces: `sleep_night.sleepStartLocalMs: integer | null`, `sleep_night.sleepEndLocalMs: integer | null`. These are local-shifted epoch ms, so read them with UTC getters. `SleepPatch` gains both fields.

- [ ] **Step 1: Failing tests.** In `parse.test.ts`:
  ```ts
  it('projects local sleep start and end (GC-59)', () => {
    expect(
      parseSleep({
        sleepTimeSeconds: 20000,
        sleepStartTimestampLocal: Date.UTC(2030, 2, 9, 23, 40),
        sleepEndTimestampLocal: Date.UTC(2030, 2, 10, 6, 55),
      })
    ).toMatchObject({
      sleepStartLocalMs: Date.UTC(2030, 2, 9, 23, 40),
      sleepEndLocalMs: Date.UTC(2030, 2, 10, 6, 55),
    });
  });
  it('leaves sleep start/end null when missing or not numbers (GC-59)', () => {
    expect(parseSleep({ sleepTimeSeconds: 20000, sleepStartTimestampLocal: '--' })).toMatchObject({
      sleepStartLocalMs: null,
      sleepEndLocalMs: null,
    });
  });
  ```
  In `project.test.ts`, add `it('stores local sleep start/end on the sleep row (GC-59)')` following the GC-51 alignment test: seed the sleep payload with both timestamps, run `projectDays`, then assert `sleepNightRepo(db).get(day)` has the two values.
- [ ] **Step 2: Run** `npx jest src/project`. Expected: FAIL (fields undefined).
- [ ] **Step 3: Implement.** Add `sleepStartLocalMs: integer()` and `sleepEndLocalMs: integer()` to `sleepNight`, each with a doc comment (local-shifted epoch ms). In `parseSleep`, use `num(p.sleepStartTimestampLocal)` and `num(p.sleepEndTimestampLocal)`. Run `npx drizzle-kit generate --name gc59_sleep_timing`.
- [ ] **Step 4: Run** `npx jest src/project && npm run db:check`. Expected: PASS, no drift.
- [ ] **Step 5: Commit** `feat(project): gc-59 project local sleep start and end`

### Task 2: Clock formatting and the `sleepTiming` tile state

**Files:**

- Modify: `src/today/format.ts`, `src/today/state.ts`
- Test: `src/today/__tests__/format.test.ts`, `src/today/__tests__/state.test.ts`

**Interfaces:**

- Consumes: `SleepNightRow.sleepStartLocalMs`, `sleepEndLocalMs` (Task 1); `sleepRows` from `loadMetricInputs`.
- Produces:
  - `formatClock(localMs: number | null): string`: `'HH:MM'` from the UTC getters, or `'—'`.
  - `minutesFromNoon(localMs: number): number`: `(h*60 + m - 720 + 1440) % 1440`.
  - `TodayState['tiles']['sleepTiming']: { start: string | null; end: string | null; bedtimeDelta: number | null }`. `start` and `end` are `'HH:MM'`. `bedtimeDelta` is minutes, positive when later than usual.

- [ ] **Step 1: Failing tests.** `format.test.ts`:
  ```ts
  expect(formatClock(Date.UTC(2030, 2, 10, 0, 38))).toBe('00:38');
  expect(formatClock(Date.UTC(2030, 2, 9, 23, 5))).toBe('23:05');
  expect(formatClock(null)).toBe('—');
  expect(minutesFromNoon(Date.UTC(2030, 2, 9, 12, 0))).toBe(0);
  expect(minutesFromNoon(Date.UTC(2030, 2, 9, 23, 40))).toBe(700);
  expect(minutesFromNoon(Date.UTC(2030, 2, 10, 0, 20))).toBe(740);
  expect(minutesFromNoon(Date.UTC(2030, 2, 10, 11, 59))).toBe(1439);
  ```
  `state.test.ts`, with a helper `at(d: string, hh: number, mm: number) = Date.parse(`${d}T${pad(hh)}:${pad(mm)}:00Z`)`:
  - `it('sleep timing: times for last night and bedtime vs the 7-night median')`: seed `day(-7)..day(-1)` with start 00:20 on the night date, plus today with start 23:40 the evening before (`at(day(-1), 23, 40)`) and end 06:55. Expect `{ start: '23:40', end: '06:55', bedtimeDelta: -40 }`.
  - `it('sleep timing: no delta with fewer than 4 of the previous 7 nights')`: 3 prior nights. Expect `bedtimeDelta: null`, with times present.
  - In the existing empty-database test: `expect(state.tiles.sleepTiming).toEqual({ start: null, end: null, bedtimeDelta: null })`.
- [ ] **Step 2: Run** `npx jest src/today`. Expected: FAIL.
- [ ] **Step 3: Implement** `formatClock` and `minutesFromNoon` in `format.ts`. In `getTodayState`: for each date in `lastDays(addDays(asOf, -1), BASELINE_DAYS)`, collect `minutesFromNoon(sleepStartLocalMs)` from `sleepByDay`. If there are 4 or more, `usual` = the median (for an even count, the mean of the two middle values). `bedtimeDelta = minutesFromNoon(today start) - usual`, or null when either side is missing.
- [ ] **Step 4: Run** `npx jest src/today`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(today): gc-59 sleep timing tile state`

### Task 3: Render the tile and reorder Overnight

**Files:**

- Modify: `src/app/today-body.tsx`, `docs/changes.md`
- Test: `src/app/__tests__/today-body.test.tsx`, `src/app/__tests__/today-body-states.test.tsx` (add `sleepTiming` to their state fixtures)

**Interfaces:**

- Consumes: `tiles.sleepTiming`, `formatDelta`, `deltaTone` (Task 2).

- [ ] **Step 1: Failing tests.** In `today-body.test.tsx`, with `sleepTiming: { start: '23:40', end: '06:55', bedtimeDelta: 25 }`: expect the text `Sleep timing`, `23:40–06:55`, and `▲ 25 min vs usual bedtime` with the warn tone class (same assertion style as the RHR tile). In `today-body-states.test.tsx` with all nulls: expect `No sleep timing for today yet`. With times but `bedtimeDelta: null`: expect `bed 23:40 · wake 06:55`.
- [ ] **Step 2: Run** `npx jest src/app`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add a `<Tile label="Sleep timing">`. The value is `${start}–${end}`, or `'—'` when `start` is null. The unit is empty. The detail is `formatDelta(bedtimeDelta, 'vs usual bedtime', 'min')`, falling back to `bed ${start} · wake ${end}`, or the empty copy when there are no times. The tone is `deltaTone(bedtimeDelta, false)`. Order the tiles: HRV, Resting HR, Sleep, Sleep timing, VO₂max (GC-60 inserts Body battery before VO₂max).
- [ ] **Step 4: Add `docs/changes.md` entry** `## GC-59: Sleep timing on Today` (newest first). Added: the two columns, `formatClock`/`minutesFromNoon`, the tile, and the 4-of-7 median rule. Gotchas: the values are local-shifted ms, so read them with UTC getters; rows projected before GC-59 have null times, so run `npm run project` over older dates to backfill; minutes are counted from noon, so a nap-style "bedtime" after 12:00 wraps.
- [ ] **Step 5: Run** `npm run verify`. Expected: all stages pass, mutation ≥ 82.5%.
- [ ] **Step 6: Commit** `feat(today): gc-59 sleep timing tile`
