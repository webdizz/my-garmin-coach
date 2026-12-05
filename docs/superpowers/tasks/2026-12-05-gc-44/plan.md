# GC-44 Plan Docs (Phase D) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the docs describe the shipped "today's options" Plan screen.

**Architecture:** Markdown-only edits to five files. The code is the source of truth, not `docs/plans/2026-11-30-plan-today-options.md`. `technical-analysis.md` (same folder as this plan), section 2, lists each behaviour and where code and plan differ; confirm a claim in `src/plan` before writing it.

Commit per task using the repository's existing convention.

## Acceptance criteria

- `docs/decisions.md` has D13 (accepted), and D11 no longer says weather yields swap suggestions.
- `docs/garmin-api.md` records the public spec review accurately, with the VO2max line corrected.
- `docs/changes.md` covers thresholds, unknown-intensity rule, determinism, pick log and server-side pick validation, with no wrong GC-15 claim.
- `docs/ui-mockup.md` Plan row: today's options and a read-only week of real activities.
- `AGENTS.md` structure lists `src/plan/library` and `src/plan/recommend`.
- Every statement matches current code, and full `npm run verify` passes (run by the calling flow's quality-gate stage).

## Global Constraints

- No source code changes. `docs/architecture.md`, `docs/mockup/index.html` and board ticket creation are out of scope.
- No secrets or real health data in docs.
- Follow the existing formats: `## Dn. Title` with Why / Status bullets; `## GC-n: title` with Added / Changed / Gotchas.
- Keep the Next-generated block at the end of `AGENTS.md`.

## Review Focus

- Plan-doc intent written as behaviour: unknown intensity is excluded (not offered), no rare-family exception, unknown typeKey is `other`.
- "1 new option/day": exactly one explore option, but it falls back to a non-new one when none is new.
- "Decision log only": rules do not read picks, but the UI does (PICKED/DONE, MATCHED PICK, Undo).
- "No workout endpoints" is false as worded.
- LLM bounded by rules is a future decision; no LLM code exists.

---

### Task 1: Decision log (D13, D11)

**Files:** Modify `docs/decisions.md:85-99`

Test-first: no — prose only; no test reads this file.

- [ ] Add `## D13.` after D12, before "Open questions", status accepted. Content:
  - Plan proposes today's options from the user's own workout library. Rules set intensity, the library supplies sessions. A static explore catalog adds one option per day (preferring a new one), and Rest is always offered.
  - Why: the Personal API lists no workout library, schedule, calendar or suggestion endpoint, and picking is easier than typing on a phone.
  - A later LLM is bounded by the rules (not built).
  - Picks are a decision log only: they never create or change activities or feed the rules. The week strip shows real Garmin activities.
  - Weather is an input to options, not a forecast UI.
- [ ] Update D11 (lines 85-90): weather no longer yields swap suggestions (see D13). Remove weather as a swap trigger and the claim that the mockup's weather swap is current. Keep the confirm-before-apply rule for any suggested change, and state that nothing in the app currently creates one (recovery included); the repo methods and read-only list remain.

### Task 2: Garmin API notes

**Files:** Modify `docs/garmin-api.md` (near line 7, line 56, Gaps at 324-331)

Test-first: no — prose only; records an external spec review.

- [ ] Add the review, dated 2026-12-05: public spec (OpenAPI 3.0.1) has 28 GET endpoints: Activity 6, Health 19, Women's Health 2, User Profile 1. No calendar, training-plan or suggestion endpoints, and none listing a workout library or scheduled workouts. The one workout path, `GET /activity-service/activity/{activityId}/workouts`, lists workouts performed during one activity (empty array when none); not probed with a real key.
- [ ] Line 56: replace "Not in the published Swagger list; found by probing." with wording that it was found by probing and is listed in the current spec as `/metrics-service/metrics/maxmet/daily/{startDate}/{endDate}`. Keep "Only days with a change."

### Task 3: Change log gaps

**Files:** Modify `docs/changes.md` (GC-41 line 6, GC-39 line 38, GC-38 line 57, GC-15 line 376)

Test-first: no — prose only.

Already present, do not repeat: zone thresholds, ceiling values, explore hash, pick log, server-side pick validation, weather thresholds.

- [ ] GC-38 gotchas, from `src/plan/library/classify.ts` and `library.ts`: training-effect fallback only when zone total is 0 (anaerobic >= 2.0 or aerobic >= 4.0 hard; aerobic >= 3.0 moderate; else easy; neither gives null); buckets < 30 min short, > 75 long, else medium; activities with null intensity are excluded from the library and never count as a hard session, but still show in the week; templates with count < 2 are dropped with no rare-family exception; unknown typeKey is `other`, null typeKey is excluded.
- [ ] GC-39: correct line 43 so "new" is preferred, not guaranteed (falls back to non-new). Add determinism: same inputs give the same pick; a change in library, ceiling or forecast can change it. Add gotcha from `src/plan/recommend/state.ts`: with an empty library, `LIBRARY_EMPTY_NOTE` replaces the ceiling note, so an alert's clinician note is not shown (record only, do not fix).
- [ ] GC-15: line 390 is wrong. Explore is picked from the catalog with the weather indoor/outdoor preference as a soft filter (`explore.ts`, `state.ts`). In line 384 drop "hardest allowed": closeness to ceiling is the ordinary ranker.
- [ ] GC-41: add what is missing about the week overview bars and pick-duration rounding (read `git show` for `2a8d4b6`, `cebc1be`, `440d825`, `20128e5` if you can run it, and the current code; describe only what survives).

### Task 4: UI mockup and AGENTS.md

**Files:** Modify `docs/ui-mockup.md:13-14,30-32`, `AGENTS.md` (Project Structure and Database sections, around lines 96-143)

Test-first: no — prose only.

- [ ] Plan row: today's options + read-only week of real activities.
- [ ] `### Plan` section: replace the swap bullet. Screen order is week strip, selected day, Suggested changes (read-only), Today card last. Options can be picked or undone. No forecast panel or badge; weather shows only in option reasons and numbers. Note that `mockup/index.html` still shows the old swap design.
- [ ] Today row: remove "weather-driven suggestions".
- [ ] AGENTS structure: update the `plan/` line to the read-only Plan screen with picks, and add `library/` (workout library built from activities) and `recommend/` (ceiling, explore, weather, today's options) beneath it.
- [ ] AGENTS Database list: "reads and writes sessions from GC-16" becomes reads and writes picks (`plan_slot`).
