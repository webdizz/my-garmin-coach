# Sleep Alignment and Duration Gate (GC-51) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When last night's sleep is under 5h30m or Garmin reports the sleep window as `BEHIND`, cap today's ceiling at `moderate` and trim the max session duration to 45 min.

**Architecture:** Mirrors GC-50. Project `sleepAlignment.status` into a new nullable `sleep_night.alignment_status` column; `ceilingFor` takes an optional `lastNight` input and applies a new rule; `getTodayOptions` wires today's `sleep_night` row in. The duration trim goes through the existing `maxDurationS` path.

**Tech Stack:** Next.js, TypeScript, Drizzle + libsql, Jest.

**Spec:** Kanboard task GC-51 (`~/.unipi/kanboard/projects/GarminConnect-4eb7b9/tasks/GC-51.md`); status values from `docs/garmin-api.md` (GC-47 section).

## Global Constraints

- Threshold: sleep `< 5h30m` = `< 19800` seconds (strictly below; exactly 5h30m does not fire). Lives in `CEILING_CONFIG.sleepShortS`.
- Late status is the payload value `'BEHIND'` (GC-47: values seen `ALIGNED`, `BEHIND`; "Atrás" is a UI label, not a payload value). Lives in `CEILING_CONFIG.sleepLateStatus`.
- Cap level is `moderate` (not `easy`); no `impactFlush`. Duration trim `CEILING_CONFIG.sleepMaxDurationS = 45 * 60`.
- Rule only lowers; never raises. Missing data means no cap.
- Editing `src/db/schema.ts` needs a migration (`npm run db:generate`; `db:check` enforces).
- No real health data in fixtures; synthetic only. No `console.*` of payloads.
- `npm run verify` must pass (mutation >= 82.5%).

## Review Focus

- Sleep exactly 19800 s: no cap. 19799 s: cap.
- No sleep row for today, or `sleepSeconds` null: no cap from duration.
- `sleepSeconds` of 0 (Garmin returns empty fields when no data): treated as missing, not as "slept 0 h".
- Status values other than `BEHIND` (`ALIGNED`, unknown strings, null, lowercase): no cap.
- Ceiling already `easy`/`rest`: trim must not raise the duration above the existing cap (take the min), and `moderate` ceiling with no other cap gets `maxDurationS` 2700 where it was `null`.
- Existing raw rows lack `alignment_status`: needs a re-sync/re-project to backfill; null means no cap.

---

### Task 1: Project sleep alignment status

**Files:**

- Modify: `src/db/schema.ts` (`sleepNight`), `src/project/parse.ts` (`SleepPatch`, `parseSleep`)
- Create: `drizzle/0012_gc51_sleep_alignment.sql` (generated)
- Test: `src/project/__tests__/project.test.ts`, parse tests where `parseSleep` is covered

**Interfaces:**

- Produces: `sleepNight.alignmentStatus: text()` (nullable); `SleepPatch.alignmentStatus: string | null`; `parseSleep` reads `payload.sleepAlignment.status` via existing `asObject`/`str`.

- [x] **Step 1: Write failing tests:** `parseSleep({ sleepTimeSeconds: 20000, sleepAlignment: { status: 'BEHIND' } })` → `alignmentStatus === 'BEHIND'`; missing `sleepAlignment`, non-object, empty-string status → `null`. In `project.test.ts`: seed a `kind: 'sleep'` raw row with `sleepAlignment.status 'ALIGNED'`, run `projectDays`, expect `sleepNightRepo(db).range(DAY, DAY)[0].alignmentStatus === 'ALIGNED'`; a payload without it leaves `null` and does not throw.
- [x] **Step 2: Run** `npx jest src/project` — Expected: FAIL.
- [x] **Step 3: Implement** column, `npm run db:generate` (keep generated name unless journal tag renamed consistently), then the parse field. Check `src/db/repos/daily-metrics.ts` upsert passes the field through (patch is spread; fix only if it whitelists columns).
- [x] **Step 4: Run** `npx jest src/project src/db && npm run db:check` — Expected: PASS.
- [x] **Step 5: Commit** `feat(project): gc-51 project sleep alignment status`

### Task 2: Sleep rule in `ceilingFor`

**Files:**

- Modify: `src/plan/recommend/ceiling.ts`
- Test: `src/plan/recommend/__tests__/ceiling-rules.test.ts` (new `describe('ceilingFor sleep gate')`, uses its `base()` and `ASOF = '2030-03-10'`)

**Interfaces:**

- Produces:
  - `CEILING_CONFIG.sleepShortS: 19800`, `sleepLateStatus: 'BEHIND'`, `sleepMaxDurationS: 2700`.
  - `export interface LastNightSleep { sleepSeconds: number | null; alignmentStatus: string | null }`
  - `CeilingInput.lastNight?: LastNightSleep | null` (optional; existing callers unchanged).
  - Rule: if `sleepSeconds` is a positive number `< sleepShortS` → cause `'short sleep last night'`, reason `ev('sleep_last_night', asOf, asOf, seconds / 3600, 'h', 1)`. If `alignmentStatus === sleepLateStatus` → cause `'sleep window behind'` (no numeric evidence beyond a `ev('sleep_alignment_behind', asOf, asOf, 1, 'flag', 1)`). Either: `max = lower(max, 'moderate')`. Both may add their causes.
  - Duration: after the existing `maxDurationS` block, when the sleep rule fired, `maxDurationS = Math.min(maxDurationS ?? Infinity, sleepMaxDurationS)`.

- [x] **Step 1: Write failing tests:** (a) 19799 s → `max 'moderate'`, `maxDurationS 2700`, cause `'short sleep last night'`, reason value `19799/3600`; (b) 19800 s → `max 'hard'`, `maxDurationS null`; (c) `BEHIND` with 28000 s → `moderate`, cause `'sleep window behind'`; (d) `ALIGNED`, `'behind'`, `null` status → no cap; (e) `lastNight` omitted/`null`, or `sleepSeconds` `null` or `0` → no cap; (f) both conditions → both causes, single `moderate`; (g) readiness `take it easy` + short sleep with `medianEasyDurationS: 1800` → `maxDurationS 1800` (min, not raised); with median `5400` → `2700`; (h) `impactFlush` stays `false`.
- [x] **Step 2: Run** `npx jest src/plan/recommend/__tests__/ceiling-rules.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** config keys (doc comments: seconds, strict `<`, GC-47 status), `LastNightSleep`, input field, and a module-private `sleepGate(lastNight): { short: number | null; late: boolean }`; place the rule after the weight block, before the `impactYesterday` block.
- [x] **Step 4: Run** `npx jest src/plan/recommend` — Expected: PASS including existing tests.
- [x] **Step 5: Commit** `feat(plan): gc-51 short or late sleep caps ceiling and trims duration`

### Task 3: Wire into Plan state, docs, verify

**Files:**

- Modify: `src/plan/recommend/state.ts` (`getTodayOptions`), `docs/changes.md`, `docs/garmin-api.md` (one line: status stored in `sleep_night.alignment_status`)
- Test: `src/plan/recommend/__tests__/state.test.ts`

**Interfaces:**

- Consumes: `loadMetricInputs(...).sleepRows` (`SleepNightRow[]`, already spans `asOf-34..asOf`); `LastNightSleep` from Task 2.
- Produces: `ceilingFor({ ..., lastNight: sleepRows.find(r => r.date === asOf) ?? null })` (map to `{ sleepSeconds, alignmentStatus }`).

- [x] **Step 1: Write failing tests** with `createTestDb()`: `sleep_night` row for `asOf` with `sleepSeconds 18000` → `getTodayOptions(db, { now })` gives `ceiling.max 'moderate'` (readiness otherwise ready), `ceiling.maxDurationS 2700`; second case `sleepSeconds 28000`, status `ALIGNED` → no `short sleep` / `sleep window behind` cause. Third: only a row for yesterday → no cap.
- [x] **Step 2: Run** `npx jest src/plan/recommend/__tests__/state.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** the wiring (destructure `sleepRows` from the existing `loadMetricInputs` result). Add a GC-51 entry to `docs/changes.md` with gotchas: 19800 s strict, `BEHIND` is the payload value (not "Atrás"), sleep row for today = last night, no backfill of old rows without re-project, cap is `moderate` not flush, duration is min of existing cap and 45 min.
- [x] **Step 4: Run** `npx jest src/plan` — Expected: PASS.
- [x] **Step 5: Verify the real payload once** (key-enabled, outside the repo): confirm `sleepAlignment` is present in `dailySleepSummariesByDate` (the range call the sync uses, `src/sync/pull.ts`); GC-47 saw it on `dailySleep`. If absent from the range shape, switch the pull to the day endpoint or add a follow-up task. Do not print payloads.
- [x] **Step 6: Run the full gate** `npm run verify` — Expected: exit 0; report verbatim. Add tests for surviving mutants if mutation < 82.5%.
- [x] **Step 7: Commit** `feat(plan): gc-51 wire sleep gate into today options`

---

## Self-Review

- Spec coverage: `< 5h30m` (Task 2), late status confirmed as `BEHIND` from GC-47 (Global Constraints, Task 1), cap at moderate (Task 2), 45 min via `maxDurationS` (Task 2), wiring (Task 3).
- Types: `alignmentStatus` (Task 1) feeds `LastNightSleep` (Task 2) used in Task 3.

## Assumptions to confirm

- Cap is `moderate`, not the Low-Impact Flush (`easy` + `impactFlush`); the task text says "Moderate or Low-Impact Flush", and `moderate` is the milder option.
- "Last night" = the `sleep_night` row dated `asOf`.
- Range endpoint carries `sleepAlignment` (verified in Task 3 Step 5).
