## Summary

The Plan screen stops being a manual editor. It becomes a read-only "what to do today" screen. It offers a few workout options built from the user's own past activities, plus one new option to try, chosen by health state.

1. **Workout library.** Past activities from the `activity` table are grouped into templates per sport, for every sport the user actually does (running, swimming, cycling, strength, walking, anything Garmin records). Each template has typical duration, distance, HR and zone split, intensity, count and last done date. The library is computed on read. There is no new table.
2. **Rules choose the intensity.** Today's readiness, signals and training load (all from `src/metrics`) set an intensity ceiling and a duration cap. The ceiling is decided by rules only, never by an LLM.
3. **Options.** Up to 3 library templates that fit the ceiling, plus **exactly one "new" option** (a session the user hasn't done in the last 90 days), plus "Rest". Every option shows its reason and the numbers used.
4. **New option source.** The first version uses a static catalog filtered by the same ceiling. An LLM version comes later as a separate ticket, because the agent layer (D4) and LLM provider and data policy (open question 5) are still undecided.
5. **Pick.** Picking an option records it as today's `plan_slot`. When the matching activity syncs, the slot is marked done. The manual add/edit/delete UI from GC-16 is removed.
6. **Week strip** stays and is read-only. Past days show what Garmin recorded (`activity` rows), never what was suggested or picked. A pick is only a decision log (suggested vs actually done) kept for later analysis of what worked. Nothing in the UI or in the rules reads it back yet.
7. **Safety.** Output is informational. An `alert` signal caps intensity at easy and shows a "consider a clinician" note.

Phases are independent and each one must pass `npm run verify`. Ship them in order: A (library), B (rules and options), C (Plan screen pivot), D (docs). The LLM "new" option is out of scope here (see Follow-ups).

## Context the implementer needs

- The public Personal API (OpenAPI 3.0.1, 28 GET endpoints, embedded in the Swagger page bundle at https://developer.garmin.com/gc-developer-program/personal/swagger-docs/) has **no** endpoints for workouts, calendar, training plans, Garmin Coach or daily suggested workouts. Do not call unlisted endpoints (user decision).
- Activity data used here already exists. `activity` table (GC-29, `src/db/schema.ts`): `typeKey`, `date`, `startTime`, `durationS`, `distanceM`, `avgHr`, `maxHr`, `teAerobic`, `teAnaerobic`, `trainingLoad`, `hrZone1S`..`hrZone5S`. It's filled by `src/project/parse.ts` from `raw_json`.
- Sync pulls 30 days on the first run, then incrementally. `MAX_DAYS = 365` (`src/sync/run.ts`). History depth is about 1 year (`docs/garmin-api.md`).
- Health state: `computeMetrics()` in `src/metrics/index.ts` returns `readiness` (`label`: `ready` | `good to train` | `take it easy` | `rest`, or `null` with a reason), `signals` (`severity`: `info` | `watch` | `alert`) and `load` (`band`: `low` | `optimal` | `high` | `very_high`), each with `Evidence[]`. `src/today/state.ts` shows how to load inputs from the DB. Reuse that loading code and don't duplicate the queries. Extract a shared loader if needed.
- Plan tables (GC-30): `plan_slot` (`date`, `weekStart`, `sport`, `sessionType`, `durationS`, `intensity` from `INTENSITIES = easy|moderate|hard`, `status` from `planned|done|skipped|moved`, `activityId`). The repo is `src/db/repos/plan.ts` (`planRepo`). The GC-16 screen is `src/app/plan/plan-body.tsx`, `src/plan/{week,state,format,actions}`, and the API is `src/app/api/plan/route.ts`.
- `training_slot` (weekly available slots) and `goal` (active goal event) exist and can be used for ranking.
- There are no LLM or validation libraries in `package.json`. Don't add any in this work.

## Implementation

### Phase A: Workout library (pure, no UI)

1. `src/plan/library/sport.ts`: `sportFamily(typeKey)` maps Garmin `typeKey` values to a family. Examples: `running`/`trail_running`/`treadmill_running` → `run`, `lap_swimming`/`open_water_swimming` → `swim`, `cycling`/`road_biking`/`indoor_cycling` → `ride`, `strength_training` → `strength`, `walking`/`hiking` → `walk`, `yoga`/`pilates`/`breathwork` → `mobility`. An unknown key becomes its own family, named after the key, so nothing is dropped. **Verify** the real `typeKey` values against the user's synced data (`SELECT DISTINCT type_key FROM activity`), not memory. Keep the map in one config object.
2. `src/plan/library/classify.ts`: `intensityOf(activity)` returns `easy` | `moderate` | `hard` | `null`.
   - From zones when zone seconds exist: `hard` if Z4+Z5 share ≥ 20%, `moderate` if Z3+ share ≥ 30%, else `easy`.
   - Otherwise from training effect: `hard` if `teAnaerobic ≥ 2.0` or `teAerobic ≥ 4.0`, `moderate` if `teAerobic ≥ 3.0`, else `easy`.
   - `null` when neither is available. These activities are still kept in the library as intensity "unknown" and are only offered on `ready`/`good to train` days.
   - Put the thresholds in an exported `CLASSIFY_CONFIG`, like `READINESS_CONFIG`.
3. `src/plan/library/classify.ts`: `durationBucket(seconds)` returns `short` (< 30 min), `medium` (30–75) or `long` (> 75).
4. `src/plan/library/library.ts`: `buildLibrary(activities, asOf)` takes the last 365 days and groups them by `family + intensity + durationBucket`. Each template holds `key` (stable string), `family`, `intensity`, `bucket`, `count`, `lastDone`, median `durationS`, median `distanceM` (null for non-distance sports), median `avgHr`, mean zone split, median `trainingLoad`, and `sampleActivityIds` (up to 3, for citations). Drop templates with `count < 2`, except when the whole family has fewer than 2 templates (so rare sports still appear). Sort by `count` desc.
5. `src/plan/library/name.ts`: `templateLabel(t)` gives a human label, e.g. "Easy run · 45 min", "Long ride · 2 h", "Hard swim · 40 min · Z4–5 22%". Use the existing format helpers where they fit.
6. Tests in `src/plan/library/__tests__/` with synthetic activities only (no real data). Cover the boundaries of every threshold (mutation testing is strict), unknown `typeKey`, missing zones/TE/duration, the `count < 2` rule, and the median for even/odd counts.

Optional in Phase A, only if raw data confirms it: Garmin's `trainingEffectLabel` (seen in activity list responses, `docs/garmin-api.md`) would be a better "kind" label (e.g. base, tempo, threshold). First check the real values in `raw_json` activity payloads. If they're present and stable, add an `te_label` column with a migration (`npm run db:generate`; `db:check` must pass), map it in `src/project/parse.ts`, and include it in the template key. Otherwise skip it and note that in `docs/changes.md`.

### Phase B: Rules and today's options (pure plus one state loader)

1. `src/plan/recommend/ceiling.ts`: `ceilingFor({ readiness, signals, load, recent })` returns `{ max: Intensity | 'rest', maxDurationS, reasons: Evidence[], note?: string }`.
   - Readiness `ready` → `hard`. `good to train` → `moderate`. `take it easy` → `easy`. `rest` → `rest`. `null` (not enough data) → `moderate` with the reason "not enough data".
   - Any `alert` signal → at most `easy`, and `note = INFORMATIONAL_NOTE` plus a clinician suggestion (reuse `src/metrics/signals.ts`). A `watch` signal lowers the ceiling by one step.
   - Load band `very_high` → at most `easy`. `high` → at most `moderate`.
   - A `hard` activity today or yesterday → at most `easy` (GC-46; was `moderate`). A `hard` activity 2 days ago → at most `moderate`. The most recent hard session decides. Windows are `CEILING_CONFIG.hardEasyDays` (1) and `hardModerateDays` (2).
   - Duration cap: `rest`/`easy` → the user's own median easy duration (default 45 min). Otherwise no cap.
   - The result is the minimum of all rules. Each rule that applied adds its `Evidence` (the numbers used).
   - Constants go in `CEILING_CONFIG`.
2. `src/plan/recommend/explore.ts`: a static `EXPLORE_CATALOG`, a list of `{ family, kind, intensity, durationS, label, why }`. It covers the families from step A1 plus generic cross-training (strength, mobility, walk), with several kinds per family (e.g. run: strides, hills, tempo, long easy; swim: drills, pull set, CSS intervals; ride: cadence drills, sweet spot; strength: full body, core). `pickExplore(catalog, library, ceiling, asOf, today)`:
   - Candidates fit the ceiling and are "new", meaning there is no library template with the same `family+intensity+bucket` and no activity of that family in the last 90 days at that intensity.
   - Prefer families the user already does (an adjacent kind) over new families. Choose deterministically per day by hashing `today` across the candidates, so the option doesn't change on refresh.
   - Returns exactly one option. If the ceiling is `rest`, return a mobility or breathwork entry.
3. `src/plan/recommend/options.ts`: `todayOptions({ library, ceiling, explore, today, trainingSlots, recentActivities })` returns:
   - `rest` (always present, first when the ceiling is `rest` or `easy` with an alert).
   - Up to 3 `library` options. These are templates with intensity ≤ ceiling, clamped to `maxDurationS`, ranked by fit to the ceiling (closest to the max first), then by variety (not the same family as yesterday), then by least recently done. If today has a `training_slot`, prefer templates that fit its length.
   - Exactly 1 `explore` option.
   - Each option has `{ id, source: 'library' | 'explore' | 'rest', family, label, intensity, durationS, reason, evidence: Evidence[] }`. The `id` is stable (template key or catalog key).
4. `src/plan/recommend/state.ts` (`import 'server-only'`): `getTodayOptions(db, { now })` loads activities (365 d), metrics inputs (shared with Today) and training slots, then calls the pure functions above. If there's no activity history at all, it returns the explore and rest options with the note "Library fills in after your first syncs".
5. Tests: a table of ceiling rules (each rule alone, combinations, the minimum wins, evidence included), explore determinism and the "new" rule, ranking order, the duration clamp, and the empty library case.

### Phase C: Plan screen becomes read-only

1. Repo (`src/db/repos/plan.ts`):
   - `pickToday({ date, sport, sessionType, durationS, intensity })` replaces any `planned` slot for that date (only one pick per day) and upserts the week. `sessionType` stores the option `id` so the pick can be traced.
   - `matchDone(date)` sets `status='done'` and `activityId` on a `planned` slot when an activity on that date has the same sport family. It only records the outcome of the pick for later analysis. A pick with no matching activity stays `planned` (no `missed` shown to the user). It never creates, edits or hides activities.
   - Call `matchDone` from the projection step after a sync (`src/project/index.ts` or the sync run). Check `.dependency-cruiser.cjs` allows that direction. If not, call it from `src/sync`.
2. API `src/app/api/plan/route.ts`: replace the `addSlot`/`updateSlot`/`deleteSlot` actions with `pick` (body: option `id`, validated against `getTodayOptions` on the server, not trusted from the client) and `unpick`. Keep the same guard order (requireSession → cross-site origin → validation) and the "errors name the field only" rule.
3. UI `src/app/plan/plan-body.tsx`:
   - The top card is "Today" with the ceiling summary (e.g. "Take it easy · HRV 41 ms vs 52 baseline") and option cards (label, intensity, duration, reason, evidence), with the explore card marked "New". The note and clinician hint show when present. Each option has a Pick button; the picked option is shown with Undo.
   - The week strip is read-only. Past days and today list the real activities from the `activity` table (sport, duration, distance), independent of any pick. Today also shows the open pick, if any. The future is empty. A small marker on an activity may show it matched a pick, but the activity is always shown, picked or not.
   - Remove the session sheet, the add/edit/delete code in `src/plan/actions.tsx`, and the unused helpers (knip will flag them). Pending `plan_suggestion` rows (weather, D11) keep rendering read-only as before.
   - The client component must not import `@/db`/`@/garmin` (ESLint `CLIENT_IMPORT_RULES`).
4. Unused repo methods (`addSlot`, `updateSlot`, `deleteSlot`) can stay if tests use them. Remove them if knip flags them.
5. Tests: route (401, 403, 400 for an unknown option id, pick then unpick), component (options render, the explore card is marked, pick/undo with mocked fetch, alert note shown, no edit form left), repo (`pickToday` replaces, `matchDone` matches by family and leaves other days alone), week strip (a past day with an activity and no pick shows the activity, a past day with a pick but no activity shows nothing, a different activity than the pick shows the real one).

### Phase D: Docs and board

1. `docs/decisions.md`: add **D13. Plan proposes today's options from the user's own workout library**. Why: the Personal API has no workout/plan/calendar endpoints, and picking is easier than typing on a phone. Rules set intensity, the library supplies sessions, and there's one new option per day. The LLM is later and bounded by the rules. Status: accepted. Update D11 to say it still applies to weather suggestions.
2. `docs/garmin-api.md`: note that the full public spec was reviewed (28 GET endpoints, groups Activity/Health/Women's Health/User Profile) and has no workout, calendar or training-plan endpoints.
3. `docs/changes.md`: one entry per phase with gotchas (thresholds, the unknown-intensity rule, explore determinism, pick validated on the server).
4. `docs/ui-mockup.md`: change the Plan row to "today's options + read-only week".
5. `AGENTS.md` project structure: update the `src/plan/` line.
6. Board: create a ticket per phase (or one ticket with phases). `start` it before work and `finish` it with a summary after verify.

### Files

- New: `src/plan/library/{sport,classify,library,name}.ts`, `src/plan/recommend/{ceiling,explore,options,state}.ts`, tests in `__tests__/` beside each.
- Edit: `src/db/repos/plan.ts`, `src/app/api/plan/route.ts`, `src/app/plan/plan-body.tsx`, `src/plan/actions.tsx`, `src/plan/state.ts`, `src/today/state.ts` (extract the shared metrics loader), the projection or sync caller for `matchDone`, and the docs listed above.
- Only with optional A-step: `src/db/schema.ts` + new migration, `src/project/parse.ts`.

### Risks

- **Thin library.** Only 30 days after the first sync. The user may need to run a 365-day pull once (the sync already supports up to `MAX_DAYS`). Document how to request it, and show the empty-library note until then.
- **Wrong intensity guesses** for sports without HR zones (strength, yoga). Those fall back to TE or `null` (unknown), and unknown is never offered on low-readiness days.
- **Explore safety.** The catalog must never exceed the ceiling. Test that every catalog entry is filtered at every ceiling level.
- **Stability.** Options may change after a midday sync. That's acceptable. Picks are stored, so a pick never changes.
- **Pick from client.** Never trust the option payload. Re-derive it on the server from `id`.
- **Mutation (Stryker, 79%)** is strict on threshold code. Test every boundary (≥ vs >).
- **Next.js in this repo has breaking changes.** Read the relevant guide in `node_modules/next/dist/docs/` before touching routes or server components.
- **Privacy.** Tests and fixtures use synthetic activities only. Never commit `fixtures/` or real data.

### Verification

- Unit tests per pure module (boundaries, empty inputs, determinism).
- Route and component tests as listed in Phase C.
- Manual check in the dev server (`npm run dev`, port 3344): options appear for today, the explore card shows, pick/undo works, and after a sync with an activity the slot shows done.
- `npm run verify` must pass in full after each phase (format, lint, typecheck, test:ci, knip, arch, db:check, secrets, mutation). Report the result, never a partial run.

### Follow-ups (not in this plan)

- **LLM explore option.** Same `pickExplore` contract. The LLM gets only aggregates (library summary, ceiling, sports), and its output is validated and clamped to the ceiling, with the catalog as fallback. Blocked on D4 (agent layer) and open question 5 (provider and data policy).
- Goal-aware ranking (e.g. long session on weekends before a race) once goals have a block length.
- Weather input from GC-15 into ranking for outdoor families.
- Use the pick log (suggested vs done) to see which options were followed and which worked. Out of scope now. Only the data is kept.

### Open questions

None blocking. Thresholds in `CLASSIFY_CONFIG` and `CEILING_CONFIG` are starting values and should be tuned on real data after Phase B.
