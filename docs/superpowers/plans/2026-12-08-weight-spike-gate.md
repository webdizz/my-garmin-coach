# GC-50 Weight-Spike Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When today's morning weight is at least 0.8 kg above the minimum morning weight of the previous 7 days, cap the ceiling at the Low-Impact Flush (`easy`, `impactFlush: true`).

**Architecture:** Weight is already pulled (`kind: 'weight'`) but only the latest reading per day, and nothing projects it. We (1) pull with `includeAll=true` so per-reading entries arrive, (2) project the morning weight into a new typed column `daily_metric.morningWeightG`, (3) add one pure rule to `ceilingFor` fed by a new input, (4) wire it in `getTodayOptions`. Every rule only lowers the ceiling.

**Tech Stack:** TypeScript, Jest, Drizzle (SQLite migration), existing `ceilingFor`.

**Spec:** Kanboard task GC-50 (`morning_weight >= weight_7d_min + 0.8 kg`, cap at Low-Impact Flush; weight in grams in Garmin responses; morning source per GC-47). Morning rule and unit: `docs/garmin-api.md` section "Running dynamics and weight spike (GC-47)". Related design: `docs/superpowers/specs/2026-12-08-hard-session-gate-design.md`.

## Global Constraints

- Weight from Garmin is in **grams** (verified GC-47). Store grams; the 0.8 kg threshold is `weightSpikeG: 800` in `CEILING_CONFIG`. Display evidence in kg.
- Morning weight = earliest `timestampGMT` of the day, converted to `Europe/London`, if its hour is `< 12`; otherwise the day has no morning weight (GC-47).
- `weight_7d_min` = minimum morning weight over the 7 days **before** today (`asOf-7` .. `asOf-1`), today excluded.
- Missing is `NULL`, never 0. A missing today weight or too little history means the rule does not fire.
- Cap = same as GC-48 flush: `max` lowered to `easy`, `impactFlush = true`. Only lowers, never raises.
- Do not log payloads or weights with `console.*`. Do not commit real health data; fixtures are synthetic.
- Do not edit `src/db/schema.ts` without a migration (`npm run db:generate`, `db:check` enforces it).
- `npm run verify` must pass before claiming done.

## Review Focus

1. Today's weight exactly 800 g above the 7-day min fires (boundary `>=`); 799 g does not.
2. Spike present but today's morning weight missing (no morning reading, or only an afternoon one): no cap.
3. Fewer than 3 readings in the prior 7 days: no cap (my decision: a single prior reading is a weak baseline). Flagged for review; value lives in `CEILING_CONFIG.weightMinReadings`.
4. A day with two readings (06:30 and 18:00 London): the earlier one is the morning weight. A day whose only reading is 12:00 London or later: `null`.
5. Summer time: 11:30 UTC in July is 12:30 London, so no morning weight; 10:30 UTC in July is 11:30 London, so it counts.
6. Existing raw rows (stored before `includeAll`) have no `allWeightMetrics`: projection yields no weight and nothing breaks. Needs a re-sync to backfill.

---

### Task 1: Pull per-reading weights

**Files:**

- Modify: `src/garmin/client.ts` (`weightRange`), `src/garmin/types.ts` (`WeightRange`)
- Test: `src/garmin/__tests__/client.test.ts`

**Interfaces:**

- Produces: `WeightRange.dailyWeightSummaries[i].allWeightMetrics?: { timestampGMT: number; calendarDate: string; weight: number }[]` (grams, epoch ms). `client.weightRange(from, to)` signature unchanged.

- [x] **Step 1: Write the failing test** in `client.test.ts`: `it('weightRange requests includeAll=true')`. Capture the requested URL in the existing stub fetch and `expect(url).toContain('/weight-service/weight/range/2026-01-01/2026-01-07?includeAll=true')`.
- [x] **Step 2: Run** `npx jest src/garmin/__tests__/client.test.ts` — Expected: FAIL (no query string).
- [x] **Step 3: Implement.** Append `?includeAll=true` in `weightRange`; add the optional `allWeightMetrics` field to the `WeightRange` summary type with a doc comment ("empty unless `includeAll=true`").
- [x] **Step 4: Run** the same command — Expected: PASS. Check the other existing weight stub (`'/weight-service'` prefix matcher) still passes.
- [x] **Step 5: Commit** `feat(garmin): gc-50 request per-reading weights`

### Task 2: Project morning weight into `daily_metric`

**Files:**

- Modify: `src/db/schema.ts` (`dailyMetric`), `src/project/parse.ts`, `src/project/index.ts` (`dailyPatch`)
- Create: `drizzle/0011_gc50_morning_weight.sql` (via `npm run db:generate`; the `meta/` files it writes are committed too)
- Test: `src/project/__tests__/parse.test.ts` (create if absent, else the existing parse test file), `src/project/__tests__/project.test.ts`

**Interfaces:**

- Produces:
  - `dailyMetric.morningWeightG: real()` (nullable, grams).
  - `export const MORNING_WEIGHT_ZONE = 'Europe/London'` and `export const MORNING_WEIGHT_BEFORE_HOUR = 12` in `parse.ts`.
  - `export function parseMorningWeight(payload: unknown): number | null` in `parse.ts`. Payload is one stored day (`{ allWeightMetrics?: { timestampGMT, weight }[] , ... }`). Returns grams of the earliest-timestamp reading whose London hour is `< 12`; `null` otherwise (non-object, missing/empty array, non-finite or non-positive weight, bad timestamp). Use `Intl.DateTimeFormat` with `hourCycle: 'h23'` for the hour; reuse `num()`.
  - `dailyPatch` adds `morningWeightG` when non-null.

- [x] **Step 1: Write failing tests** for `parseMorningWeight` (synthetic epoch ms values):
  - one reading at 08:30 London winter → returns its weight (e.g. `81200`).
  - two readings 06:30 and 18:00 London → returns the 06:30 weight.
  - only reading at 12:00 London → `null`; empty `allWeightMetrics` → `null`; `{}` and `null` → `null`.
  - July: `Date.UTC(2030,6,1,11,30)` → `null` (12:30 BST); `Date.UTC(2030,6,1,10,30)` → weight.
  - Earliest is picked even when the array is unsorted.
    And in `project.test.ts`: seed `kind: 'weight'` with one morning reading, `projectDays`, expect `dailyMetricRepo(db).get(DAY)` to have `morningWeightG` equal to the seeded grams; a payload without `allWeightMetrics` leaves it `null` and does not throw.
- [x] **Step 2: Run** `npx jest src/project` — Expected: FAIL (function and column missing).
- [x] **Step 3: Implement** the column, run `npm run db:generate` (rename the generated file to `0011_gc50_morning_weight.sql` only if the journal tag is updated consistently; otherwise keep the generated name), then `parseMorningWeight` and the `dailyPatch` line.
- [x] **Step 4: Run** `npx jest src/project src/db && npm run db:check` — Expected: PASS.
- [x] **Step 5: Commit** `feat(project): gc-50 project morning weight`

### Task 3: Weight-spike rule in `ceilingFor`

**Files:**

- Modify: `src/plan/recommend/ceiling.ts`
- Test: `src/plan/recommend/__tests__/ceiling.test.ts` (new `describe('ceilingFor weight spike')`)

**Interfaces:**

- Consumes: `DailyPoint` from `@/metrics/types` (`{ date: string; value: number | null }`), `addDays`.
- Produces:
  - `CEILING_CONFIG.weightSpikeG: 800`, `CEILING_CONFIG.weightWindowDays: 7`, `CEILING_CONFIG.weightMinReadings: 3`.
  - `CeilingInput.morningWeights?: DailyPoint[]` (grams, any order; optional so existing callers and tests are untouched).
  - When the rule fires: `max` lowered to `easy`, `impactFlush = true`, cause `'weight spike vs 7-day minimum'`, reasons `ev('weight_morning', asOf, asOf, kg, 'kg', 1)` and `ev('weight_7d_min', from, to, minKg, 'kg', n)` where kg = grams / 1000 and `from`/`to` are `asOf-7`/`asOf-1`.
  - Module-private `weightSpike(points, asOf): { todayG; minG; n } | null`.

- [x] **Step 1: Write failing tests** (use the file's existing `base()` helper; `ASOF` is `2030-03-10`; build points with a local helper `w(date, grams)`). Prior days `2030-03-05..09`:
  - min 80000 over 5 readings, today 80800 → `max 'easy'`, `impactFlush true`, cause present, reasons contain `weight_morning` value `80.8` and `weight_7d_min` value `80`.
  - today 80799 → not capped (`max 'hard'`), `impactFlush false`.
  - today missing (no point for `ASOF`, or value `null`) → not capped.
  - only 2 prior readings, spike present → not capped.
  - a reading dated `ASOF` is excluded from the min; readings dated `2030-03-02` (outside window) are ignored (a low old value does not create a spike).
  - `morningWeights` omitted → behaves exactly as before (existing tests stay green).
  - spike plus impact streak: `impactFlush` true, cause list has both, `max` `easy`.
- [x] **Step 2: Run** `npx jest src/plan/recommend/__tests__/ceiling.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** config keys, input field, `weightSpike`, and the rule placed after the impact-streak block. Combine the flag as `impactFlush = streakFlush || weightFlush`. Doc comment on the new config keys states grams and the prior-7-days definition.
- [x] **Step 4: Run** the same command — Expected: PASS including pre-existing tests.
- [x] **Step 5: Commit** `feat(plan): gc-50 weight spike caps ceiling at low-impact flush`

### Task 4: Wire into Plan state, docs, verify

**Files:**

- Modify: `src/plan/recommend/state.ts` (`getTodayOptions`), `docs/changes.md`, `AGENTS.md` (only the DB table line for `daily_metric` if it lists columns; otherwise leave)
- Test: `src/plan/recommend/__tests__/state.test.ts`

**Interfaces:**

- Consumes: `loadMetricInputs(...).metricRows` (`DailyMetricRow[]` now carrying `morningWeightG`) — this already spans `asOf-34..asOf`, which covers the window; no extra query.
- Produces: `ceilingFor({ ..., morningWeights: metricRows.map(r => ({ date: r.date, value: r.morningWeightG })) })`.

- [x] **Step 1: Write the failing test** in `state.test.ts` using `createTestDb()`: upsert `daily_metric` rows with `morningWeightG` of 80000 for 5 prior days and 80900 for today, call `getTodayOptions(db, { now })`, expect `ceiling.max` `'easy'`, `ceiling.impactFlush` true. Second case: same rows with today at 80100 → no `weight spike` cause.
- [x] **Step 2: Run** `npx jest src/plan/recommend/__tests__/state.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** the wiring in `state.ts` (destructure `metricRows` from the existing `loadMetricInputs` result). Add a `docs/changes.md` entry for GC-50 with gotchas: grams, London morning rule, `includeAll` needs a re-sync to backfill older days, min over prior 7 days with at least 3 readings, flush semantics.
- [x] **Step 4: Run** `npx jest src/plan` — Expected: PASS.
- [x] **Step 5: Run the full gate** `npm run verify` — Expected: exit 0; report the result verbatim. Mutation score must stay at or above 82.5%; add tests for surviving mutants in the new code if it drops.
- [x] **Step 6: Commit** `feat(plan): gc-50 wire weight spike into today options`

---

## Self-Review

- Spec coverage: threshold 0.8 kg (Task 3), grams (constraints, Task 3), rolling 7-day min (Task 3), morning source per GC-47 (Task 2), cap at Low-Impact Flush (Task 3, wired in Task 4). Gap closed: raw data had no per-reading entries, so Task 1 adds `includeAll`.
- Types: `morningWeightG` (Task 2) is consumed in Task 4; `morningWeights: DailyPoint[]` (Task 3) matches Task 4 usage.

## Assumptions to confirm

- "Low-Impact Flush" = `easy` + `impactFlush` (as GC-48), not a new level.
- Window excludes today; minimum 3 prior readings.
- Hard-coded `Europe/London` for the morning hour (GC-47 finding); not read from settings.
