# Technical Research

**Task**: plan today options docs
**Generated**: 2026-12-05
**Research path**: filesystem

---

## 1. Original Context

"GC-44 — Plan docs: D13, garmin-api, changes, mockup, AGENTS (Phase D). Plan: docs/plans/2026-11-30-plan-today-options.md, Phase D. Acceptance: docs/decisions.md: add D13 (accepted): Plan proposes today's options from the user's own workout library; rules set intensity, library supplies sessions, 1 new option/day, LLM later bounded by rules; picks are a decision log only, the strip shows real Garmin activities; weather is an input to options not a forecast UI. Update D11 (weather no longer swap suggestions). docs/garmin-api.md: full public spec reviewed, 28 GET endpoints (groups Activity/Health/Women's Health/User Profile), no workout/calendar/plan endpoints. docs/changes.md entry with gotchas (thresholds, unknown-intensity rule, determinism, pick log, pick validated on server). docs/ui-mockup.md Plan row: today's options + read-only week of real activities. AGENTS.md project structure: src/plan/library, src/plan/recommend. Final npm run verify. Documentation-only task: the docs must describe what the code actually does now (including later tickets such as GC-45, GC-46, GC-15), so verify each claim against src/plan, src/db and git log, and report which parts of these docs are already written and where code differs from the plan."

---

## 2. Codebase Findings

### Existing Implementations

**Status of each Phase D deliverable**

| Deliverable                      | State today                                                                                                                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/decisions.md` D13          | Missing. Log ends at D12, then "Open questions".                                                                                                                                                                        |
| D11 update                       | Not done. D11 still says "weather and recovery can trigger a swap ... Apply / Keep ... accepted (mockup)". Only open question 8 was updated (GC-15).                                                                    |
| `docs/garmin-api.md` spec review | Missing. No "28" or "OpenAPI" text. Line 56 and Gaps (line 328) mention the Swagger list.                                                                                                                               |
| `docs/changes.md`                | Largely written: entries GC-38, GC-39, GC-41, GC-46, GC-15. No entry for the week overview bars (`2a8d4b6`, GC-45 follow-ups `cebc1be`, `440d825`) or pick-duration rounding (`20128e5`). Gaps and errors listed below. |
| `docs/ui-mockup.md`              | Not done. Plan row (line 14) and "### Plan" section (line 35) still describe the swap/apply design; Today row (line 13) says "weather-driven suggestions".                                                              |
| `AGENTS.md` structure            | Not done. `plan/` line reads "Plan screen (GC-16: week math, read state, session form and delete actions)"; no `library/`, `recommend/`; `weather/` and `metrics/`, `project/` are absent from the tree.                |

**Purpose: propose today's options (what the docs must describe)**

- Library, `src/plan/library/library.ts` (`buildLibrary`): computed on read, 365 days. Key `family|intensity|bucket|teLabel` (`-` when absent). Drops rows with no date, family, positive duration **or intensity**; drops every template with count < 2; sorts by count then key. Holds medians of duration, distance, avg HR, load, and up to 3 Garmin ids. No zone split.
- `sport.ts`: families run, swim, ride, strength, walk, mobility; any unknown typeKey is `other`; null typeKey is excluded. Indoor = strength, mobility; outdoor = run, ride, walk, other; swim neutral.
- `classify.ts` `CLASSIFY_CONFIG`: zones first (Z4+Z5 >= 20% hard; else Z3+Z4+Z5 >= 30% moderate; else easy); training effect only when zone total is 0 (anaerobic >= 2.0 or aerobic >= 4.0 hard; aerobic >= 3.0 moderate; else easy); neither gives null. Buckets: < 30 min short, > 75 long, else medium. `name.ts` labels have no zone share; collisions get the teLabel, then `#n`.
- Ceiling, `src/plan/recommend/ceiling.ts` (`CEILING_CONFIG`), lowest cap wins:
  - readiness ready=hard, good to train=moderate, take it easy=easy, rest=rest, no score=moderate
  - any alert signal caps at easy and sets the note; a watch steps down one level once, never to rest
  - load very_high=easy, high=moderate
  - hard session 0-1 days ago=easy, 2 days=moderate (GC-46), most recent decides
  - duration cap only for easy/rest: median easy duration, else 45 min
- Explore, `explore.ts` `pickExplore`: 16-entry static `EXPLORE_CATALOG`. Within ceiling (rest ceiling: easy mobility only); weather indoor/outdoor preference applied first (soft); then "new" (no library template with same family+intensity+bucket and not done in 90 days), **falling back to non-new** when none is new; then familiar families; then FNV-1a hash of the day. Same inputs give the same pick; a change in library, ceiling or forecast can change it.
- Options, `options.ts`: up to 3 library (none when ceiling is rest) + exactly 1 explore + rest. Rest goes first when ceiling is rest or an alert is active, otherwise last. Library ranking: weather preference, closeness to ceiling, fits today's training slot, differs from yesterday's family, least recently done, key. Durations clamped to the cap.
- Loader, `state.ts` `getTodayOptions`: forecast older than 24 h or no `weather.location` means no weather. Empty library: `note = LIBRARY_EMPTY_NOTE` (explore and rest still offered).
- Weather, `weather.ts` `WEATHER_CONFIG`: wet at >= 1 mm or >= 60% (only if `limits.noRain`); extreme above maxC, below minC, or wind >= 40 km/h. Wet/extreme today prefers indoor; dry today with non-dry tomorrow prefers outdoor. Never raises the ceiling.
- Consumers of `getTodayOptions`: `src/app/plan/plan-body.tsx:334`, `src/app/api/plan/route.ts:39,73`.

**Purpose: record the pick**

- `src/app/api/plan/route.ts`: actions `pick` (id must be one of today's server-computed options; date is server's day) and `unpick`. Rest is pickable (sport `rest`, intensity null).
- `src/db/repos/plan.ts:329-460`: `pickToday` replaces the open pick, refuses when done (409); `unpickToday`; `pickFor`; `matchDone` marks `done` on the first same-family activity that day. Only rows passing `isPickOptionId` (`src/plan/pick-id.ts`) are touched.
- `src/plan/match.ts` `matchPicks`, called from `src/sync/run.ts:106` after projection.
- The pick **is read back by the UI** (`src/plan/state.ts`: `todayPick`, `matchedPick`). The rules (`recommend/`) do not read `plan_slot`.

**Purpose: show the week**

- `src/plan/state.ts` `getPlanState` + `plan-body.tsx`: screen order is Week, selected day, Suggested changes, **Today card last** (the plan said top). Week strip: 7 day links with minute bars shaded by easy/hard share, prev/next, total minutes, split (moderate counts as easy), 80/20 target text when a goal exists. All from the `activity` table.
- Day card shows real activities with a `MATCHED PICK` tag; today also shows the pick line.
- Option cards: label, intensity, duration, reason, collapsed "Numbers used", `NEW` tag, Pick/Undo, `PICKED`/`DONE` tag. A pick no longer offered still shows with Undo.

**Purpose: weather shown or acted on**

- No forecast panel or badge on Plan; weather appears only inside option reason text and evidence. The location form is on You (GC-15).
- `plan_suggestion` rows still render read-only (`plan-body.tsx` `PendingSuggestions`), but nothing in `src` outside the repo calls `propose`, `apply`, `keep` or `recordForecast`. `weather_forecast` and `needsRecheck` have no callers.

### Decisions Already in the Code

- Library is computed, not stored (`library.ts`); `activity.teLabel` was added (migration 0006) and is part of the template key.
- Unknown intensity is **excluded** from the library (`library.ts`, `intensity === null` is skipped). The plan said keep as "unknown" and offer on ready days. Such activities also never count as a hard session. They still show in the week, without intensity.
- No rare-family exception to the count >= 2 rule (the plan had one).
- Unknown typeKey becomes `other` (plan: its own family).
- Hard-session windows are `hardEasyDays` 1 / `hardModerateDays` 2 (plan text already amended by GC-46).
- Repo methods `addSlot` remains in `plan.ts:269`; `updateSlot`/`deleteSlot` removed.
- Matching is in `src/sync`, not in `src/project`.
- Docs convention: `docs/decisions.md` uses `## Dn. Title` with Why / Status bullets; `changes.md` uses `## GC-n: title` with Added/Changed/Gotchas, "Newest first" (GC-15 is currently at the bottom, line 376, and GC-41 sits above the later GC-46).

### Task Statements Checked Against the Code

| Statement                                                            | Result                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan proposes options from the user's own library                    | Holds, plus a static catalog for the explore option and Rest.                                                                                                                                                                                                                    |
| Rules set intensity, library supplies sessions                       | Holds (`ceilingFor`, `todayOptions`).                                                                                                                                                                                                                                            |
| 1 new option/day                                                     | Holds for "exactly one explore option"; "new" is not guaranteed (fallback to non-new).                                                                                                                                                                                           |
| LLM later, bounded by rules                                          | Unverified as code: no LLM code; plan Follow-ups only.                                                                                                                                                                                                                           |
| Picks are a decision log only                                        | Holds for rules and activities; the UI does read the pick (PICKED/DONE, MATCHED PICK, Undo). The plan's "nothing in the UI reads it back" is contradicted.                                                                                                                       |
| Strip shows real Garmin activities                                   | Holds.                                                                                                                                                                                                                                                                           |
| Weather is an input, not a forecast UI                               | Holds for Plan.                                                                                                                                                                                                                                                                  |
| Weather no longer creates swap suggestions                           | Holds: nothing creates suggestions at all. D11's confirm rule survives in the repo and the read-only list. D11 also names recovery as a trigger. The plan's Phase D wording ("D11 still applies to weather suggestions") is the opposite of this ticket's.                       |
| 28 GET endpoints, groups Activity/Health/Women's Health/User Profile | Holds: parsed today from the live Swagger bundle (see Section 8).                                                                                                                                                                                                                |
| **No workout** endpoints                                             | **Contradicted**: the spec lists `GET /activity-service/activity/{activityId}/workouts`. It returns workouts performed during one activity. No path lists a workout library, scheduled workouts or suggestions.                                                                  |
| No calendar/plan endpoints                                           | Holds (no path matches calendar, plan, coach or schedule).                                                                                                                                                                                                                       |
| changes.md needs entry with these gotchas                            | Partly written. Present: zone thresholds (GC-38), ceiling values (GC-46/39), explore determinism (GC-39), pick log and server validation (GC-41), weather thresholds (GC-15). Absent: unknown-intensity rule, TE thresholds, duration buckets, count < 2 drop, non-new fallback. |
| AGENTS.md needs `src/plan/library`, `src/plan/recommend`             | Holds: absent.                                                                                                                                                                                                                                                                   |

**Existing doc text that the code contradicts**

- `changes.md` GC-15: "Explore is one fixed entry and is not re-ranked by weather; only its note changes." Wrong: `state.ts` passes `weatherPlan(weather)?.prefer` to `pickExplore`, which filters by it.
- `changes.md` GC-15: dry-before-wet "outdoor options first, hardest allowed": "hardest" is the ordinary closeness-to-ceiling ranker, not a weather rule.
- `garmin-api.md` line 56: VO2max "Not in the published Swagger list". The current spec lists `/metrics-service/metrics/maxmet/daily/{startDate}/{endDate}`.
- `docs/architecture.md:44`: plan tables "Not wired to any screen yet"; line 31 "Re-check weather against the plan every 6 h" (outside the named files).
- `AGENTS.md` Database list: "the Plan screen reads and writes sessions from GC-16" (now picks only).

### Consumers of Changed Contracts

- No code contract changes. D11 is referenced by `changes.md` (GC-30 "Behaviour (D11)") and `architecture.md:43`; both describe repo behaviour that still exists.
- `docs/README.md` indexes the edited files and needs nothing from them. It was the only index found.
- `docs/mockup/index.html` still shows the weather swap (lines 839-866); `ui-mockup.md` calls it a design reference.

### Architecture and Layers Affected

Documentation only: `docs/decisions.md`, `docs/garmin-api.md`, `docs/changes.md`, `docs/ui-mockup.md`, `AGENTS.md`.

### Integration Points

`src/plan` reads `src/db`, `src/metrics`, `src/you`; `src/sync/run.ts` calls `src/plan/match.ts`.

### Patterns and Conventions

See "Docs convention" above. AGENTS.md has a Next-generated block at the end that should stay.

---

## 3. Documentation Findings

### Guides and Architecture Docs

No `.ai-run/guides/` use found for this area. Relevant: the five target docs, `docs/architecture.md`, plan docs under `docs/plans/` (`2026-11-30-plan-today-options.md`, `2026-12-01-01a231b5.md` for GC-15).

### Architectural Decisions

D11 (confirm suggested changes), D4 (agent layer open), open question 5 (LLM provider/data policy), open question 8 (weather, resolved in GC-15).

### Derived Conventions

See Section 2.

---

## 4. Testing Landscape

### Existing Coverage

`src/plan/__tests__/` (actions, match, state, week), `src/plan/library/__tests__/library.test.ts`, `src/plan/recommend/__tests__/` (ceiling, explore, explore-weather, options, state, weather, weather-rows), `src/app/plan/__tests__/`.

### Testing Framework and Patterns

Jest; Stryker for mutation (break 82.5; the plan doc says 79). `stryker.config.mjs` `mutate` includes `db/repos/plan-rules.ts` but no `src/plan/**`.

### Coverage Gaps

None added by a docs change. No test seen for an active alert with an empty library (searched `recommend/__tests__/state.test.ts`).

---

## 5. Configuration and Environment

### Environment Variables

None specific to this task.

### Configuration Files

`package.json` `verify`; `format:check` covers `src/**` only, so Markdown edits are not format-checked. `.gitleaks.toml` applies to docs.

### Feature Flags and Deployment Concerns

Settings `weather.location`, `weather.timezone`, `weather.limits`. No flags.

---

## 6. Risk Indicators

- Writing "no workout endpoints" as the task words it would be false: `/activity-service/activity/{activityId}/workouts` exists.
- Copying the plan doc into D13 or changes.md would misstate unknown intensity, rare families, unknown typeKeys, "new" guarantee, pick read-back and Today card position.
- Possible code defect (outside docs scope): `recommend/state.ts` sets `note = library.length === 0 ? LIBRARY_EMPTY_NOTE : ceiling.note`, so with an empty library an alert's clinician note is not shown.
- The task says D11 "weather no longer swap suggestions"; the plan's Phase D says D11 "still applies to weather suggestions". They conflict.
- `Speculative:` `architecture.md` lines 31 and 44 and the GC-15 explore gotcha are stale and may be worth correcting in the same change; the first two are not in the acceptance list.
- Plan Phase D step 6 (board tickets) is not in the acceptance text.
- `npm run verify` was not run during this research; it includes slow mutation testing.

---

## 7. Summary for Complexity Assessment

The change surface is five Markdown files and no code, schema or config. No new technical pattern is involved. About half of the work already exists: `changes.md` has entries for GC-38, 39, 41, 46 and 15. D13, the D11 update, the garmin-api spec note, the mockup Plan text and the AGENTS.md structure are not written.

The effort is in accuracy. The shipped code differs from the plan document in several places, and one acceptance claim ("no workout endpoints") is contradicted by the live public spec. No tests cover prose; `npm run verify` is the required gate and checks nothing about Markdown content beyond secret scanning.

---

## 8. External References

- `docs/plans/2026-11-30-plan-today-options.md` (resolved). Phase D: D13 "Why: the Personal API has no workout/plan/calendar endpoints, and picking is easier than typing on a phone. Rules set intensity, the library supplies sessions, and there's one new option per day. The LLM is later and bounded by the rules. Status: accepted."
- https://developer.garmin.com/gc-developer-program/personal/swagger-docs/ (resolved 2026-12-05, spec embedded in the page component bundle). OpenAPI 3.0.1, 28 paths, 28 GET operations. By tag: Activity 6, Health 19, Women's Health 2, User Profile 1. `GET /activity-service/activity/{activityId}/workouts`: "Retrieves workouts performed during an activity"; "Returns an empty array when no workouts are found". Not probed with a real key.
