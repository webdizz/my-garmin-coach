# Session Phases and Non-Running Templates (GC-52, GC-53, GC-54) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every explore idea shows its warm-up, main set and cool-down with minutes that add up to the session; add the three prescribed non-running sessions (Zone 2 walk, core/push-ups/90/90, pool swim); treat swim as indoor; make the explore pick respect the Low-Impact Flush.

**Architecture:** New `src/plan/recommend/phases.ts` owns the `SessionPhase` type and `trimPhases`. Each `ExploreEntry` gets `phases`; `todayOptions` copies them onto the explore `TodayOption`, trimmed to the clamped duration. The option card renders them always visible. GC-52/53 upgrade `walk-brisk` and `strength-core` in place (keys kept, `pick-id.ts` validates stored picks by key); GC-54 adds `swim-free`. `isIndoor('swim')` becomes true. A `flush` flag on two entries drives the flush preference in `pickExplore`.

**Tech Stack:** Next.js, TypeScript, React, Jest (+ jsdom render tests).

**Spec:** Kanboard GC-52, GC-53, GC-54 (`~/.unipi/kanboard/projects/GarminConnect-4eb7b9/tasks/GC-5{2,3,4}.md`) plus user decisions below.

## Global Constraints

- User decisions (2026-12-09): replace `walk-brisk` and `strength-core` in place; add swim as a new entry (keep `swim-pull`); swim is indoor globally; on a flush day explore excludes runs and prefers flush entries; **every** explore entry has warm-up / main / cool-down phases, **always visible** on the card, with `durationS` per phase that **sums to the entry's `durationS`**.
- `why` stays a one-line purpose; the prescription (HR, cadence, sets, distances) lives in phase `detail`.
- Phase parts are exactly `'warmup' | 'main' | 'cooldown'`, in that order, one of each. UI labels: `Warm-up`, `Main`, `Cool-down`.
- Clamped duration: trim `main` first, then `cooldown`, then `warmup`; drop phases that reach 0; the result sums to the shown duration.
- Keys `walk-brisk` and `strength-core` must not change.
- `npm run verify` must pass (mutation >= 82.5%).

## Catalog content (exact; minutes are phase durations)

| key                                 | label                           | int.     | total | warm-up                                    | main                                                                        | cool-down                    |
| ----------------------------------- | ------------------------------- | -------- | ----- | ------------------------------------------ | --------------------------------------------------------------------------- | ---------------------------- |
| run-strides                         | Easy run with strides           | easy     | 30    | 10 Easy jog                                | 15 Easy run with 6x20 s strides, walk back between                          | 5 Easy jog to a walk         |
| run-hills                           | Hill repeats                    | hard     | 40    | 12 Easy jog and drills                     | 18 6-8x60 s hard uphill, jog down to recover                                | 10 Easy jog on the flat      |
| run-long-easy                       | Long easy run                   | easy     | 60    | 10 Easy jog, build to conversational       | 45 Steady conversational pace                                               | 5 Walk                       |
| run-tempo                           | Tempo run                       | moderate | 45    | 12 Easy jog with 3 strides                 | 20 Comfortably hard, steady pace                                            | 13 Easy jog                  |
| swim-drills                         | Technique drills                | easy     | 35    | 8 Easy mixed strokes                       | 20 Catch-up and side-kick drills, rest as needed                            | 7 Easy backstroke            |
| swim-pull                           | Pull set                        | moderate | 40    | 8 Easy freestyle                           | 25 Pull buoy freestyle at a steady effort                                   | 7 Easy backstroke            |
| swim-css                            | Threshold intervals             | hard     | 45    | 10 Easy freestyle with a few build lengths | 25 8x100 m at threshold pace, 15 s rest                                     | 10 Easy backstroke           |
| **swim-free** (new, after swim-css) | Pool swim (Natação Livre)       | moderate | 45    | 8 Easy backstroke and freestyle            | 30 Freestyle and backstroke, 1,000-1,400 m in total, zero breaststroke kick | 7 Easy backstroke            |
| ride-cadence                        | Cadence drills                  | easy     | 45    | 10 Easy spin                               | 25 5x3 min at 100+ rpm, light gear, 2 min easy between                      | 10 Easy spin                 |
| ride-sweet-spot                     | Sweet spot ride                 | moderate | 60    | 15 Easy spin, build gradually              | 35 2x15 min just below threshold, 5 min easy between                        | 10 Easy spin                 |
| ride-vo2                            | VO2 intervals                   | hard     | 50    | 15 Easy spin with 3 short openers          | 25 5x3 min hard, 2 min easy spin between                                    | 10 Easy spin                 |
| strength-full-body                  | Full-body strength              | moderate | 50    | 10 Mobility and light warm-up sets         | 35 Compound lifts, 3x8 each, 2 reps in reserve                              | 5 Easy stretching            |
| **strength-core** (GC-53)           | Core, push-ups and 90/90 unload | easy     | 20    | 3 4x15 s stomach vacuums                   | 7 3x10 slow dead bugs, 3 sets of push-ups stopping 2 reps short of failure  | 10 90/90 floor decompression |
| mobility-flow                       | Mobility flow                   | easy     | 20    | 5 Joint circles, head to toe               | 12 Slow flow through hips, spine and shoulders                              | 3 Easy breathing lying down  |
| mobility-breath                     | Breathwork                      | easy     | 15    | 2 Settle in, natural breathing             | 10 Slow breathing, longer exhale than inhale                                | 3 Sit quietly                |
| **walk-brisk** (GC-52)              | Zone 2 brisk walk               | easy     | 40    | 5 Easy walk, build to HR 108 bpm           | 27 Flat route at HR 108-118 bpm, cadence under 145 spm                      | 8 90/90 floor decompression  |
| walk-hills                          | Hill walk                       | moderate | 60    | 10 Easy walk on the flat                   | 40 Steady uphill walking, easy on the way down                              | 10 Easy walk on the flat     |

`kind`/`why` for the three ticket entries: `strength-core` kind `'core and push-ups'`, why `'Trunk and upper-body work with no impact, then a floor unload.'`; `walk-brisk` kind `'zone 2 walk'`, why `'Low-impact aerobic time at an easy heart rate.'`; `swim-free` kind `'freestyle and backstroke'`, why `'The water takes the load off the joints.'`. All other `kind`/`why`/`durationS` values stay as they are.

## Review Focus

- Clamp shorter than warm-up + cool-down (e.g. 60 min long run clamped to 12 min): phases still sum to 12 (Task 3 test).
- Clamp equal to or above the entry duration: phases unchanged (Task 3 test).
- Flush day where only runs and mobility fit: pick is mobility, never a run (Task 5 test).
- Wet flush day: indoor flush `strength-core` beats `walk-brisk` (Task 5 test).
- Adding `swim-free` moves hash-based picks over the full catalog: a test that pins an exact key only because of the hash index gets its input adjusted, not the rule (Task 2, Step 4).

---

### Task 1: Phases on every catalog entry (incl. GC-52, GC-53 upgrades)

**Files:**

- Create: `src/plan/recommend/phases.ts`
- Modify: `src/plan/recommend/explore.ts` (`ExploreEntry`, all `EXPLORE_CATALOG` entries)
- Test: `src/plan/recommend/__tests__/explore-catalog.test.ts`; `explore-rules.test.ts` `entry()` helper gains a default `phases`

**Interfaces:**

- Produces (`phases.ts`): `export type PhasePart = 'warmup' | 'main' | 'cooldown'`; `export interface SessionPhase { part: PhasePart; durationS: number; detail: string }`.
- Produces (`explore.ts`): `ExploreEntry.phases: readonly SessionPhase[]` (required).

- [x] **Step 1: Write failing tests:** pinned `CATALOG` in `explore-catalog.test.ts` gets `phases` for every entry from the table (minutes as `n * 60`) and the new `strength-core`/`walk-brisk` label/kind/why/duration. Add `it('every entry has warm-up, main and cool-down in order, summing to its duration')` iterating `EXPLORE_CATALOG`: `phases.map(p => p.part)` equals `['warmup','main','cooldown']`, every `durationS > 0`, sum equals `entry.durationS`.
- [x] **Step 2: Run** `npx jest src/plan/recommend/__tests__/explore-catalog.test.ts` — Expected: FAIL.
- [x] **Step 3: Implement** `phases.ts` types and the catalog values. Update `entry()` in `explore-rules.test.ts` (and any other `ExploreEntry` literal the typechecker flags) with `phases: []`.
- [x] **Step 4: Run** `npx jest src/plan && npm run typecheck` — Expected: PASS.
- [x] **Step 5: Commit** `feat(plan): gc-52 gc-53 session phases for every explore idea`

### Task 2: Swim is indoor + pool swim entry (GC-54)

**Files:**

- Modify: `src/plan/library/sport.ts` (`INDOOR_FAMILIES` + comments), `src/plan/recommend/explore.ts` (insert `swim-free` after `swim-css`)
- Test: `src/plan/library/__tests__/sport.test.ts`, `explore-catalog.test.ts`, `options.test.ts` (or `weather.test.ts`, whichever builds wet-day options), `state-inputs.test.ts:254`

**Interfaces:**

- Produces: `isIndoor('swim') === true`; `isOutdoor('swim')` stays `false`; catalog key `swim-free`.

- [x] **Step 1: Write failing tests:** `isIndoor('swim')` → `true`; pinned catalog gains `swim-free` from the table; `it('a wet day ranks a swim template as indoor')`: library `[run easy, swim easy]`, ceiling `easy`, wet today → first library option `family === 'swim'`, `reason` contains `'Indoor option.'`; `state-inputs.test.ts:254` expected families `['mobility', 'strength', 'swim']`.
- [x] **Step 2: Run** `npx jest src/plan` — Expected: FAIL.
- [x] **Step 3: Implement:** add `'swim'` to `INDOOR_FAMILIES`, fix the "swim is neutral" comments (GC-54), add the entry.
- [x] **Step 4: Run** `npx jest src/plan src/app` — Expected: PASS (see Review Focus on hash-moved tests).
- [x] **Step 5: Commit** `feat(plan): gc-54 pool swim template, swim counts as indoor`

### Task 3: Explore option carries phases, trimmed to the clamp

**Files:**

- Modify: `src/plan/recommend/phases.ts` (add `trimPhases`), `src/plan/recommend/options.ts` (`TodayOption`, explore option)
- Test: `src/plan/recommend/__tests__/phases.test.ts` (new), `options.test.ts`

**Interfaces:**

- Produces: `export function trimPhases(phases: readonly SessionPhase[], targetS: number): SessionPhase[]`; `TodayOption.phases?: SessionPhase[]` (set on explore only; library and rest omit it).

- [x] **Step 1: Write failing tests** with phases `W=600, M=2700, C=300` (total 3600):
  - target 3600 and 4000 → unchanged copy.
  - target 2700 → `[W 600, M 1800, C 300]`.
  - target 800 → main dropped, `[W 600, C 200]`.
  - target 500 → `[W 500]`.
  - target 0 → `[]`.
  - result never mutates the input array.
  - `options.test.ts`: explore option `phases` equal the entry's phases when not clamped; with `ceiling.maxDurationS = 1200` on a 3600 s entry the phases sum to 1200 and equal `durationS`; library and rest options have no `phases` key.
- [x] **Step 2: Run** `npx jest src/plan/recommend` — Expected: FAIL.
- [x] **Step 3: Implement** `trimPhases`: excess = sum − target; take from `main`, then `cooldown`, then `warmup`; filter out 0-length phases; keep original order. In `todayOptions` set `phases: trimPhases(e.phases, durationS)` using the already clamped `durationS`.
- [x] **Step 4: Run** `npx jest src/plan` — Expected: PASS.
- [x] **Step 5: Commit** `feat(plan): explore option carries phases trimmed to the duration cap`

### Task 4: Show phases on the option card

**Files:**

- Modify: `src/app/plan/plan-body.tsx` (`OptionCard`)
- Test: `src/app/plan/__tests__/plan-body-render.test.tsx`

**Interfaces:**

- Consumes: `TodayOption.phases`.

- [x] **Step 1: Write failing tests:** an explore option with phases `[warmup 600 'Easy jog', main 1200 'Steady', cooldown 300 'Walk']` renders a list (`role="list"`, aria-label `'Session phases'`) with items `'Warm-up · 10 min · Easy jog'`, `'Main · 20 min · Steady'`, `'Cool-down · 5 min · Walk'` in that order, visible without interaction (not inside `<details>`); an option without `phases` (or with `[]`) renders no such list.
- [x] **Step 2: Run** `npx jest src/app/plan` — Expected: FAIL.
- [x] **Step 3: Implement** a `<ul aria-label="Session phases">` between reason and "Numbers used", one `<li>` per phase, 12-13 px, part label in `--color-muted`; label map `PHASE_LABEL: Record<PhasePart, string>`; minutes via `Math.round(durationS / 60)`. Keep `'use client'` rules: import only the type from `@/plan/recommend/phases`.
- [x] **Step 4: Run** `npx jest src/app && npm run lint` — Expected: PASS.
- [x] **Step 5: Commit** `feat(plan): show warm-up, main and cool-down on explore cards`

### Task 5: Explore respects the Low-Impact Flush

**Files:**

- Modify: `src/plan/recommend/explore.ts` (`ExploreEntry.flush`, two catalog flags, `pickExplore`)
- Test: `explore-rules.test.ts` (new `describe('pickExplore on a Low-Impact Flush day')`), `explore-catalog.test.ts`, `state-inputs.test.ts` (`impact streak from runs only`)

**Interfaces:**

- Produces: `ExploreEntry.flush?: boolean`, `true` on `walk-brisk` and `strength-core` only.
- Consumes: `Ceiling.impactFlush`.

- [ ] **Step 1: Write failing tests** (`flushCeil = { ...ceil('easy'), impactFlush: true }`, over every day in `DAYS`):
  - `[entry('r'), entry('w', { family: 'walk' })]` → always `'w'`.
  - `[entry('r'), entry('m', { family: 'mobility' })]` → always `'m'`.
  - `[entry('w1', { family: 'walk' }), entry('f', { family: 'walk', flush: true }), entry('m', { family: 'mobility' })]` → always `'f'`; same with `recent = [fact('walk', 'easy', TODAY)]` → `'f'`.
  - `[entry('fw', { family: 'walk', flush: true }), entry('fs', { family: 'strength', flush: true })]`, prefer `'indoor'` → always `'fs'`.
  - Without flush: the flush-preference catalog yields some non-`'f'` pick across `DAYS`; `[entry('r'), entry('w', { family: 'walk' })]` yields some `'r'`.
  - Catalog: `walk-brisk` and `strength-core` gain `flush: true`; `it('only walk-brisk and strength-core are flush entries')` → sorted keys `['strength-core', 'walk-brisk']`.
  - State: after three high-cadence runs, explore option `id` is in `['walk-brisk', 'strength-core']`.
- [ ] **Step 2: Run** `npx jest src/plan/recommend` — Expected: FAIL.
- [ ] **Step 3: Implement** in `pickExplore` (signature unchanged): after the ceiling filter, if `impactFlush` drop `family === 'run'` (empty → `mobilityFallback`); after the weather step, if `impactFlush` narrow to `flush` entries when any exist; fresh/familiar/hash steps unchanged. Update the JSDoc order; doc comment on `flush`.
- [ ] **Step 4: Run** `npx jest src/plan` — Expected: PASS.
- [ ] **Step 5: Add `docs/changes.md` entry** `## GC-52, GC-53, GC-54: Session phases and non-running templates` (newest first). Added: phases on every explore idea and the card, `trimPhases` rule, three entries, swim indoor, flush preference. Gotchas: walk/core keys unchanged so old picks show the new labels; swim indoor re-ranks library swims on wet days; flush preference applies after weather (wet flush day → core, not walk); a clamp trims main first, so a short cap can drop the main set entirely; library options have no phases.
- [ ] **Step 6: Run** `npm run verify` — Expected: all stages pass, mutation >= 82.5%.
- [ ] **Step 7: Commit** `feat(plan): gc-52 gc-53 explore respects low-impact flush`
