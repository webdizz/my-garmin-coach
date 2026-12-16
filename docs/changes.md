# Recent changes

Per-ticket log of what landed, with gotchas. Newest first. Not required reading for every task:
open the entry for the area you are touching.

## Today: merged Sleep tile and quieter tiles

**Changed:**

- One Sleep tile replaces Sleep and Sleep timing: duration, `score N`, and a ▲/▼ minutes change against the 7-day average sleep (`tiles.sleep.deltaMin`, green when longer, amber when shorter).
- Overnight is a 2×2 grid: HRV / Resting HR, Sleep / Body battery. VO₂max moved to its own Fitness section above Signals.
- Body battery's overnight gain is coloured (green gain, amber drain) instead of neutral.
- `formatDelta` returns `''` for a change that rounds to zero, so no tile shows "no change …". The VO₂max tile then falls back to `last reading <date>`.

**Removed:**

- The Sleep timing tile, the `Bedtime usual needs 4 nights` line and the deep-sleep time in the Sleep detail. `tiles.sleepTiming` is still in `TodayState` but no longer rendered.

**Gotchas:**

- The arrow compares duration, not bedtime; the baseline needs 4 nights in the last 7 days, otherwise nothing is shown.
- The baseline is your own average, not a fixed 7 h target.

## GC-60: Overnight body battery on Today

**Added:**

- Two columns for the overnight body battery: level at wake and gain over the night.
- `parseOvernightBattery` reads them from the stored payload, using a 90-minute window around sleep.
- A Body battery tile in the Overnight grid, in two columns: HRV / Resting HR, Sleep / Sleep timing, Body battery / VO₂max. It shows the wake level and a ▲/▼ overnight gain (neutral tone), or `level at wake` when the gain is unknown and `—` when there is no reading.

**Gotchas:**

- This is not `bodyBatteryCharged`; the tile reads the level readings.
- A start level from before midnight comes from the previous day's payload.
- Sparse readings can leave one side null (wake or gain).
- Run `npm run project` over older dates to backfill the new columns.

## Sleep timing tile: duration as primary value

**Added:**

- The Sleep timing tile shows the sleep window length (end − start) as its value, with the `HH:MM–HH:MM` range, an explanation line and the ▲/▼ bedtime delta below.

**Gotchas:**

- Duration is the window end − start, not `sleepSeconds`. The Sleep tile still shows time asleep.
- With a missing time, or an end not after the start, the tile falls back to the lone time, range or `—`.
- `TodayState` and the usual-bedtime baseline are unchanged.

## GC-59: Today: sleep timing tile

**Added:**

- Overnight section on Today shows bedtime and wake time. Bedtime is compared with the usual bedtime, the median of the previous 7 nights.
- The usual bedtime needs 4 nights with a start time. Below that the comparison is not shown.
- The median is shared in `src/metrics/baselines.ts`.

**Gotchas:**

- Local-shifted ms are read with UTC getters. No zone is stored.
- Rows projected before GC-59 show `—` until `npm run project` is re-run over those dates.
- Minutes are counted from 12:00, so a bedtime after midnight sorts after an evening one.
- The tone follows Garmin's BEHIND status, not the clock delta. The tile is display-only; the Plan ceiling is unchanged.

## GC-58: You screen: manageable Goal, Training slots removed

**Changed:**

- `GoalForm` (event and date) sets, replaces or clears the goal. `POST /api/you` gained `clearGoal`; `youProfileRepo.clearGoal()` deactivates the active goal.
- The Training slots section is gone, and `slots` with it from `YouState`.

**Gotchas:**

- The form has no target field, so saving a goal drops any existing `target`. The column and `setGoal`'s `target` input remain.
- The `training_slot` table and `addSlot`/`activeSlots` stay, unused by the screen.
- Unsaved goal edits are overwritten if the saved goal changes while the form is open (review CR-001, accepted).

## You screen: manual coordinates removed from the Weather card

**Changed:**

- The manual name/latitude/longitude form (`WeatherLocationForm`, `locationFromFields`) is gone. Place search is the only way to set the location.
- New "Remove location" button (`RemoveLocation`), shown only when a location is set. It sends `setWeatherLocation` with `location: null`.

**Gotchas:**

- A place the geocoder does not return can no longer be set.

## You screen: place search for the weather location

**Added:**

- `src/weather/geocode.ts` (server-only): `searchPlaces(query, fetchImpl?)` against Open-Meteo geocoding (`geocoding-api.open-meteo.com`, no key, 5 s timeout, strict parsing).
- `POST /api/you/places` `{ query }` → `{ places }`: session + same-origin guarded, query 2–80 chars, 502 on provider failure. Nothing is logged or echoed.
- `PlaceSearch` on the You screen (300 ms debounce, abort of stale requests). Tapping a result calls the existing `setWeatherLocation` action, so the forecast refresh is unchanged. The `Place` type lives in `src/weather/input.ts` (browser-safe).

**Gotchas:**

- The geocoding endpoint path and field names (`results[].name/latitude/longitude/admin1/country`) were checked against a live response on 2026-12-14. An empty match returns no `results` key, which parses as no places.
- New outbound host: `geocoding-api.open-meteo.com`. Labels are cut to 60 characters to fit `parseWeatherLocation`.
- The manual label/lat/lon form was kept as a fallback here and removed later (see the entry above).

## GC-52, GC-53, GC-54: Session phases and non-running templates

**Added:**

- Every explore idea carries `phases` (warm-up, main, cool-down; `SessionPhase` in `src/plan/recommend/phases.ts`). Durations sum to the idea's `durationS`. The explore card shows all three phases, always.
- `trimPhases(phases, targetS)`: clamps a session to the duration cap. Trims `main` first, then `cooldown`, then `warmup`; phases that reach 0 are dropped.
- Three new or replaced ideas: `walk-brisk` (GC-52, replaces the old walk, same key), `strength-core` (GC-53, replaces the old core idea, same key) and `swim-free` (GC-54, "Pool swim (Natação Livre)"). `swim-pull` stays. Swim is indoor globally (`isIndoor`).
- `ExploreEntry.flush?: boolean`, set only on `walk-brisk` and `strength-core`.
- `pickExplore` on a Low-Impact Flush day (`ceiling.impactFlush`): drops runs after the ceiling filter (empty falls back to `mobilityFallback`), then after the weather step narrows to `flush` entries when any exist. Fresh, familiar and hash steps are unchanged.

**Gotchas:**

- Keys `walk-brisk` and `strength-core` did not change, so an old saved pick with those keys shows the new labels and phases.
- Swim is indoor. On a wet day, library swims re-rank as indoor options.
- The flush preference applies after weather. A wet flush day gives `strength-core`, not `walk-brisk`. A dry flush day can give either.
- A clamp trims `main` first, so a short duration cap can drop the main set entirely. Only the warm-up and cool-down remain.
- Library options have no phases. Only explore ideas carry them.

## GC-51: Short or late sleep caps today's options (moderate, 45 min)

**Added:**

- `sleep_night.alignmentStatus`: Garmin `sleepAlignment.status`, projected from the stored sleep payload (`src/project/parse.ts`, `parseSleep`). Nullable.
- `ceilingFor` takes `lastNight` (`LastNightSleep`, now exported). Sleep under 19800 s (5h30m) or alignment status `BEHIND` caps the ceiling at `moderate` with causes "short sleep last night" and/or "sleep window behind". Max session duration is trimmed to 45 min (`sleepMaxDurationS`).
- `getTodayOptions` picks the `sleep_night` row dated `asOf` from `loadMetricInputs` and passes it as `lastNight`. No extra query.
- Thresholds in `CEILING_CONFIG`: `sleepShortS` 19800, `sleepLateStatus` 'BEHIND', `sleepMaxDurationS` 2700.

**Gotchas:**

- Short means strictly below 19800 s. Exactly 5h30m does not fire; 19799 s does.
- `BEHIND` is the payload value. The "Atrás" label is UI text and is not matched.
- The sleep row for today is last night. A row for yesterday does not count.
- Rows synced before this change have no `alignment_status`. Re-sync or re-project the older dates to backfill; a null status means no late cap. Duration still works from `sleep_seconds`.
- The cap is `moderate`, not the Low-Impact Flush. `impactFlush` is not set by this rule.
- Duration is the min of the existing cap and 45 min. When the ceiling is already `easy` with a shorter median, the shorter one stays.
- Missing row, `sleepSeconds` null or 0, and unknown status strings all mean no cap.

## GC-50: Weight spike caps today's options (Low-Impact Flush)

**Added:**

- `daily_metric.morningWeightG`: the morning weigh-in in grams, projected from the stored `weight` payload (`src/project/parse.ts`, `parseMorningWeight`).
- `ceilingFor` takes `morningWeights`. Today's morning weight at least 800 g above the minimum of the prior 7 days caps the ceiling at `easy` with cause "weight spike vs 7-day minimum" and sets `impactFlush`. The cap is Low-Impact Flush (`easy` + `impactFlush`), not a new level.
- `getTodayOptions` passes `metricRows` as `morningWeights`. No extra query, since `loadMetricInputs` already spans `asOf-34..asOf`.
- Weight client asks for every reading (`includeAll=true`) on the weight range call.
- Thresholds in `CEILING_CONFIG`: `weightSpikeG` 800, `weightWindowDays` 7, `weightMinReadings` 3.

**Gotchas:**

- Weight is grams everywhere (`latestWeight.weight`, `morningWeightG`, `weightSpikeG`). Divide by 1000 only for display.
- Morning rule: the earliest reading whose London hour is before 12:00 (`Europe/London`, hard-coded, not read from settings). A reading at or after 12:00 London is not morning, so a day with only such readings has no `morningWeightG`.
- `includeAll=true` adds per-reading entries (`allWeightMetrics`) to each day; the daily summary fields are unchanged. Days synced before this change have no per-reading data, so re-sync the older date range to backfill `morningWeightG`.
- The minimum is over the prior 7 days (today excluded). Fewer than 3 prior readings means no spike check. Missing today means no cap.

## GC-32: Coach schema (threads, messages, FTS, memory, attachments)

**Added:**

- Tables `coach_thread`, `coach_message`, `message_attachment`, `coach_memory` (migration `0009`) and the FTS5 table `coach_message_fts`.
- Repos `coachThreadRepo`, `coachMessageRepo` (incl. `search`), `coachAttachmentRepo`, `coachMemoryRepo` in `src/db/repos/coach-*.ts`.

**Changed:**

- Threads are free-form, not one per plan week. D8 is rewritten in `docs/decisions.md`.

**Gotchas:**

- The FTS table is hand-written in the migration. It has no FK, so `coachThreadRepo.remove` deletes FTS rows first, in the same transaction.
- `coachMessageRepo.append` writes the FTS row in the same transaction as the message. Direct SQL writes skip the index.
- `search` quotes each term, so FTS syntax in user input is treated as literal text.
- Synthetic data only. No real messages or health data in tests.

## GC-18: Trends screen (Recharts, real cards, range contract)

**Added:**

- Recharts 3.11.3 (commit 5f72b1e). `src/components/trend-chart.tsx` draws the trend panels; a touch shows the value at that point.
- Trends cards are HRV, VO2max, training load ratio and resting HR, each with its own error state. The mock data is gone.

**Changed:**

- Range contract is 7D, 30D, 90D and 180D, labelled 7D, 30D, 90D and 6M. The old 1Y option (365 days) is now 6M (180 days). Unknown values fall back to 30D.
- Training load shows the last 90 days for ranges over 90 days (`LOAD_DISPLAY_DAYS` in `src/trends/load-training-load.ts`). A 6M view does not show six months of load.

**Removed:**

- uPlot (commit a5f7156). `src/components/hrv-uplot-chart.tsx`, `src/trends/uplot-series.ts` and their tests went with it. The D14 decision is superseded in `docs/decisions.md`.

**Measured (`next build`, gzipped first-load JS of `/trends`):**

- Main: 197.5 KB (uPlot). Current branch: 287.0 KB (Recharts). About 89.5 KB more.
- Computed from `.next` chunks, because the Turbopack build prints no First Load JS column. Not measured on an iPhone.

**Gotchas:**

- A worktree of main cannot reuse a symlinked `node_modules` under Turbopack; the build needs its own `npm ci`.

## GC-31: Trends series queries (schema, bucketing, HRV on seriesRepo)

**Added:**

- `src/db/repos/series.ts` `seriesRepo(db)`: one typed query per trends panel (`hrv`, training load, VO2max and the rest), each returning a series for a date range. Grain comes from `TRENDS_RANGES` (`src/trends/ranges.ts`): `grainFor(days)` gives `day` for 30 days or fewer and `week` above that, so 7D and 30D are daily and 90D and 1Y are weekly.
- Shared bucketing (`src/db/repos/bucket.ts`):
  - A bucket with no data is `null`, never `0`. A gap must not read as zero load or zero HRV.
  - VO2max uses the last value in the range. It prefers the running sport and falls back to the generic VO2max reading. There is no all-sport fallback, so a cycling-only reading does not stand in for running VO2max.
  - Weeks run Monday to Sunday and are keyed by their Monday. Partial weeks at both ends of the range are kept.
- `src/trends/hrv-series.ts` and `src/trends/load-hrv.ts` read `seriesRepo.hrv` instead of the old `buildHrvSeries` path, which is retired.
  - At 90D and 1Y the HRV panel plots weekly means, one point per Monday-keyed week.
  - The old gap-fill is retired. Gaps stay `null`.
  - The band (the 28-day range) is computed from the 28-day daily read, not from the weekly points.
- `src/trends/uplot-series.ts`: adapter from a series to uPlot data. The chart is unchanged, so the adapter has a parity test and its own test but no production consumer yet.
- Migration `0008_sparkling_monster_badoon.sql` adds `activity_start_time_idx` on `activity(date, startTime)`, declared in `src/db/schema.ts`. `activity_date_idx` is kept.
  - Migration ordering was checked: `getDb()` runs migrations before the sync scheduler starts, so the index build cannot race a scheduled sync write.
  - Not measured: build time on a large `activity` table, and whether a manual sync that starts during the build hits SQLITE_BUSY.

**Not done:**

- `addDays` was not re-exported from a shared module. Task 8 was skipped. `addDays` stays local in `src/trends/window.ts` and `src/metrics/dates.ts`. This is a follow-up, not finished work.

**Follow-ups:**

- Today keeps its own resting-HR gap-fill copy in `src/today/state.ts` (around lines 109-112). It should move to the shared bucketing rules in a later change.
- `activity_date_idx` is kept. Check whether the new index makes it redundant before dropping it.
- The D14 status line is stale. It was not updated in this change.
- Training load is capped at 90D. Activity history beyond one year is unverified (`docs/garmin-api.md`).
- The VO2max sport is chosen per requested range, so the 7D view can differ from Today's 400-day choice.

**Gotchas:**

- A `null` bucket is a gap, not a zero. Any new panel must keep that rule, or it will plot false lows.
- The weekly HRV point at 90D and 1Y is a new rule. Its chart reading has not been checked on real data.

## GC-41: Plan screen is read-only; pick today's option (Phase C)

**Added:**

- `planRepo.pickToday()` replaces the day's open (`planned`) pick, with its forecast and suggestions. A `done` pick is refused (409). `unpickToday()` removes an open pick. `pickFor()` reads the day's pick.
- `planRepo.matchDone(date, familyOf, isPickId)` links each open pick to the first same-family activity that day (by slot id) and marks it `done`. It only writes `plan_slot`.
- `src/plan/pick-id.ts` `isPickOptionId()`: a pick's `sessionType` is an option id (`rest`, an explore key, or a template key `family|intensity|bucket|teLabel`). `pickToday`, `unpickToday`, `pickFor` and `matchDone` only touch rows that pass this check.
- `src/plan/match.ts` `matchPicks()`, called from the sync run after projection. A failure is recorded as `[match]` and does not fail the pull.
- `/api/plan` accepts `pick` (id checked against today's options on the server) and `unpick` (date taken on the server).
- Plan screen: Today card (limit, note, options with NEW tag, collapsed "Numbers used", Pick/Undo), read-only week strip of real activities, week load from activities.
- Week overview: one card replaces the separate strip and week-load chart. Each day is a link with a bar of recorded minutes, scaled to the busiest day and shaded easy to hard by that day's easy share (neutral when no intensity), with screen-reader text for minutes and hard share. Day label and number sit above a fixed-height bar area. Total minutes and the easy/hard split sit below.
- `getPlanState` returns `dayEasyPercent`; `--color-hard` design token; a layout spacer replaces the body bottom padding so the last card clears the tab bar.

**Removed:**

- Session add/edit/delete UI (`SessionSheet`, `DeleteSession`), `updateSlot`, `deleteSlot`, `PlanSession`, the forecast badge and the intensity form helpers.

**Gotchas:**

- A pick is a log only: nothing is shown as "missed", and activities are never created, hidden or edited.
- A pick can outlive its option when the ceiling moves after a sync; the card still shows it with Undo.
- Legacy manual slots (free-text `sessionType`, created before this change) are never deleted by a pick or unpick and never matched to an activity. The Plan screen does not show them, so they stay in the database only.
- `pickFor` ignores `skipped` and `moved` rows. A skipped slot on the date does not hide the new pick.
- A late pick (made after the activity synced) is matched on the next sync that stores today's activities. `pickToday` does not match immediately. Sync re-pulls the last 3 days each run, so this is at most one sync later.
- Week-load minutes and the easy share now come from activities. Moderate counts as easy.
- A library median of an even count can be fractional (for example 1800.5 s). `/api/plan` rounds the pick duration to whole seconds, because slots accept only whole seconds.

## GC-46: Hard session caps the next day at easy

**Changed:**

- `src/plan/recommend/ceiling.ts`: a hard session today or yesterday now caps the ceiling at `easy` (was `moderate`). A hard session 2 days ago caps at `moderate`. The most recent hard session decides. `CEILING_CONFIG.hardLookbackDays` is replaced by `hardEasyDays` (1) and `hardModerateDays` (2).

**Not yet done (from the ticket's review list):** Z4+Z5 threshold, TE-only fallback in `classifyIntensity`, and the wording of the "Fits the moderate ceiling" note.

## GC-39: Plan rules, intensity ceiling and today's options (Phase B)

**Added:**

- `src/plan/recommend/ceiling.ts`: `ceilingFor()` takes the lowest cap of readiness, signals (alert forces easy with the informational note and clinician hint; watch steps down one level), load band, and a hard session on today or yesterday. Easy/rest get a duration cap (user median easy duration, default 45 min).
- `src/plan/recommend/explore.ts`: static `EXPLORE_CATALOG` and `pickExplore()`, which returns exactly one session per day within the ceiling, preferring a "new" one (no matching library template and not done in the last 90 days) and falling back to a non-new one when none is new. The final choice is by a hash of the day.
- `src/plan/recommend/options.ts`: `todayOptions()` returns rest, up to 3 library sessions ranked by ceiling fit, slot fit, variety, recency and key, and one explore session. Weather input is typed but not used yet.
- `src/plan/recommend/state.ts`: server-only `getTodayOptions()` loader.
- `src/metrics/load-inputs.ts`: shared loader for the metrics inputs, now used by both Today and Plan.

**Configuration:**

- Starting values in `CEILING_CONFIG`: a hard session today or yesterday caps at easy (`hardEasyDays`), 2 days ago caps at moderate (`hardModerateDays`), 45 min default easy duration. Tune on real data after GC-40.

**Gotchas:**

- No screen uses `getTodayOptions` yet (GC-40); knip may flag it until then.
- Determinism: the same inputs give the same explore pick. A change in the library, ceiling or forecast can change it within a day.
- With an empty library, `LIBRARY_EMPTY_NOTE` replaces the ceiling note in `recommend/state.ts`, so an alert's clinician note is not shown.
- `Evidence` is numeric only; rules that have no natural number use a metric name such as `readiness_score` or `days_since_hard_session`.

## GC-38: Workout library (Phase A, pure module, no UI)

**Added:**

- `activity.teLabel` (nullable text, Garmin `trainingEffectLabel`), migration `0006_gc38_activity_te_label`
- `src/plan/library/`: `sport.ts` (typeKey to family), `classify.ts` (intensity, duration bucket, `CLASSIFY_CONFIG`), `library.ts` (`buildLibrary`, 365-day window, groups of 2+), `name.ts` (`templateLabel`)
- Synthetic tests on every threshold boundary; parse tests for `teLabel` present, missing, and empty; activityRepo round-trip of `teLabel` through migration 0006

**Gotchas:**

- Templates key on `teLabel`, so groups are thinner. Activities synced before GC-38 have `teLabel` null until reprojected. Sync only reprojects the days it pulls, so backfill with the projection script (it reads `raw_json`, so no Garmin calls are made):

  ```bash
  # last 366 days (the maximum span per run)
  npm run project -- --days 366
  # older history: repeat with an explicit window, at most 366 days each
  npm run project -- --from 2028-01-01 --to 2028-12-31
  ```

  The script upserts by Garmin activity id, so it is idempotent. Rows without a `trainingEffectLabel` in their raw payload stay null. Covered by `src/project/__tests__/project.test.ts` (backfills teLabel on a pre-migration row).

- Intensity uses HR zones first (Z4+Z5 at 20% is hard, Z3+ at 30% is moderate), then training effect
- Unknown non-null `typeKey` maps to family `other`; a null `typeKey` is excluded
- The training-effect fallback applies only when the zone total is 0: anaerobic >= 2.0 or aerobic >= 4.0 is hard, aerobic >= 3.0 is moderate, otherwise easy. With neither zones nor training effect the intensity is null
- Duration buckets: under 30 min is short, over 75 min is long, otherwise medium
- An activity with null intensity is excluded from the library and never counts as a hard session. It still shows in the Plan week
- Templates seen fewer than 2 times are dropped. There is no exception for rare families

## GC-16: Plan week and session CRUD (no schema change)

**Added:**

- `src/db/repos/plan.ts`: `planRepo.updateSlot` (edits only the given fields; a new `date` moves the slot to its week; `null` clears an optional field) and `planRepo.deleteSlot` (removes the slot's forecast and suggestions in one transaction, since there are no foreign keys). Done slots are refused for both
- `PlanNotFoundError` extends `PlanStateError`: unknown ids. The route maps it to 404, other state errors to 409
- `POST /api/plan` (`src/app/api/plan/route.ts`) dispatches `addSlot`, `updateSlot` and `deleteSlot`. Guard order copied from `/api/you`: session, cross-site origin, then validation. Minutes from the UI are converted to seconds here. Bad input returns 400 naming the field only
- `src/plan/state.ts` (`getPlanState`): read-only week state (days, minutes per day, 80/20 split, goal, pending suggestions, stored weather limits). Moderate counts as easy. Null durations are excluded from load and split
- `src/plan/week.ts`, `src/plan/format.ts`, `src/plan/actions.tsx` (`SessionSheet` add/edit form, `DeleteSession` with confirm; `useTransition` + `router.refresh()`, `role="alert"` on refusal)
- `src/app/plan/plan-body.tsx` renders from `PlanState`: week strip with prev/next links (`?week=`, `?day=`), inline add/edit/delete, read-only pending suggestions, week load bars in minutes. Empty states for no sessions and no intensity
- The mock `PLAN`, `PlanDay` and `hardSharePercent` are removed from `src/mock/screens.ts`

**Behaviour:**

- The header shows the active goal's event, or "No goal set". There is no "week N of M": the goal does not store a block length
- The forecast badge appears only when a `weather_forecast` row exists for the slot (real forecasts are GC-15)
- Pending suggestions are shown read-only. Apply and Keep stay in GC-17
- The 80/20 split counts moderate as easy. This is a product call, and the screen now says so under the week load
- 0 minutes means "no duration" (stored as null). It shows "No duration", and it is excluded from the load and the split

**Gotchas:**

- No schema change and no migration
- The plan doc's "week 3 of 8" was dropped as an invented number; the week's date range is shown instead
- Apply/Keep is still GC-17
- **Behaviour change from the previous Plan screen:** the Apply and Keep buttons on suggested changes are gone. Pending suggestions are now read-only text until GC-17. This is deliberate, so anyone looking for the buttons knows where they went
- The forecast read is one query per week (`planRepo.forecastsForSlots`), not one query per slot

## GC-30: Plan tables, suggestion rules and weather rows (not wired to UI)

**Added:**

- Migration `0005_gc30_plan_tables` with four tables in `src/db/schema.ts`: `plan_week` (keyed by its Monday), `plan_slot`, `plan_suggestion` (`pending` / `applied` / `kept`, with the slot's `previousSnapshot`), `weather_forecast` (one row per slot, `ok` computed on write). Weekly load needs no table: it is a query over `activity.trainingLoad`
- `src/db/repos/plan.ts` (`planRepo`): weeks, slots, `propose` / `apply` / `keep` / `undo`, `recordForecast`, `needsRecheck`, `weeklyLoad`. Each transition runs in `db.transaction`, and a wrong state or unknown id throws `PlanStateError`
- `src/db/repos/plan-rules.ts` (pure): `weatherOk`, `DEFAULT_WEATHER_LIMITS` (no rain, 3-28 °C), `isStale` (6 h, strictly older)
- `src/db/repos/day.ts`: `addDays`, `mondayOf`, `assertMonday`
- `weather.limits` is a typed key in `SettingsMap`. Nothing reads or writes it yet
- Tests use synthetic dates in 2030. `plan-rules.ts` is added to the Stryker `mutate` list

**Behaviour (D11):**

- Propose stores a pending suggestion and never touches the slot. Only apply changes a slot. Apply writes the slot row to `previousSnapshot` and sets status `moved` when the date changes, all in one transaction
- Keep marks the suggestion kept and leaves the slot alone. Undo returns an applied or kept suggestion to `pending`. Undoing an applied one writes back only the columns its patch changed (plus `status` when apply moved the slot and nothing changed it since), so a link or status set after apply is kept
- Undo of an applied suggestion is refused while a later applied one exists on the same slot. Apply gives each decision a strictly later `decidedAt` on that slot, so two applies in the same millisecond still order correctly
- Apply refuses a `done` slot, since a change would drop its done mark. Ids are checked on write: `goalId` (goal), `slotRef` (training slot), `activityId` (activity), and `noRain` must be a boolean. A pending suggestion is not re-checked against the slot when applied, so a second one on the same slot applies on top of the first, and its reason and metrics describe the state when it was proposed

**Gotchas:**

- Not wired to UI yet. Plan keeps its mock data until GC-16, and the apply/keep UI is GC-17. Real forecasts are GC-15
- Weather `ok` uses rain (`precipMm`) and temperature only. `precipProbPct` is stored but not judged. `ok` is null when neither judged field has a value
- The weather limits are a stored default, not a decided source (decisions open question 8)
- `weeklyLoad` groups by the local `activity.date` and omits weeks with no activity. A week with only null loads reports `load: null`, not 0. Weeks before the 30-day first pull are partial
- `plan_slot.slotRef` and `plan_suggestion.slotId` are not database foreign keys, matching the other tables. Checks happen in the repo

## First sync: 30-day window until the first success

**Added:**

- `src/sync/run.ts`: when `run()` gets no `days`, it pulls `FIRST_SYNC_DAYS` (30) until a run has succeeded, then `DEFAULT_DAYS` (3). A failed first run keeps the 30-day window, so the backfill is retried in full
- `POST /api/sync` omits `days` by default and lets the service choose. Sending `days` still works and is validated as before

**Gotchas:**

- The window is chosen by "has any run succeeded", not by an empty database. An existing install that only pulled 3-day windows keeps the 3-day default. Backfill it once with `POST /api/sync {"days":30}`, then run `npm run project` if typed rows are missing for the older days
- A 30-day first pull is about 150 calls. The 429 backoff stops the run, and the next scheduled run retries the same window

## GC-14: Today screen on stored data

**Added:**

- `src/today/state.ts`: `getTodayState(db, { running, now })` reads `daily_metric`, `sleep_night`, `activity` and `vo2max_reading` through repos, runs `computeMetrics`, and returns plain data. Strict today: no fallback to an older day
- `src/today/why.ts`: the "Why" sentence, built from the readiness components with their real values and baselines. No LLM. With no score it returns the readiness reason
- `src/today/format.ts`: pure formatters (`48 ms`, `7h12`, `▼ 3 ms vs baseline`) and delta tone
- `src/app/today-body.tsx`: the render, from a `TodayState` only. The page (`src/app/page.tsx`) loads state at request time behind `Suspense`, like the You screen
- Readiness ring driven by the score. Inputs with no data for today are listed as "not weighted". Signals carry their severity tag and evidence, and the informational note comes from `src/metrics/signals.ts`
- Resting HR chart: 30 days, gaps kept, axis from the data, the shaded band is the 7-day range
- `src/components/chart-geometry.ts`: `lineGeometry` takes `(number | null)[]`. Gaps break the path, and min/max come from present values. All-number output is pinned byte-for-byte in tests
- The `TODAY` mock and the Rain Saturday card are removed (weather is GC-15). Plan and Trends keep their mock data

**Gotchas:**

- Strict today: before the watch syncs, today's sleep and HRV are absent, the readiness inputs drop out, and the score may be null. The screen says so rather than showing a number
- VO₂max is read over 400 days, not the 35-day window, because Garmin stores a reading only when the value changes
- The VO₂max tile shows whatever sport is stored. The converter stores only `generic` (see GC-29), so the `running` preference is not yet used
- The server's local zone sets the day, as on the You screen. The greeting and date label use the same clock
- `INFORMATIONAL_NOTE` is exported from `src/metrics/signals.ts` and rendered from there, never retyped
- The inline "no data" states are GC-14's. Route-level `loading.tsx`, `error.tsx`, service worker and offline reads belong to GC-37

## GC-29: Typed health tables and the raw-to-typed converter

**Added:**

- Tables in `src/db/schema.ts` (migration `0004_gc29_health_tables`): `daily_metric` (keyed by day: resting HR, HRV, body battery charged/drained, stress, steps), `sleep_night` (keyed by day), `vo2max_reading`, `fitness_age`, `activity` (keyed by Garmin id)
- Repos: `src/db/repos/daily-metrics.ts`, `activity.ts`, `day.ts` (`parseDay`, `DayInputError`)
- `src/project/`: `parse.ts` maps each stored payload to columns (pure, mutation-tested). `projectDays` and `projectFitnessAge` write typed rows from `raw_json`
- `src/sync/run.ts` calls the converter after the raw writes. Only days stored in this run are re-read. A converter failure becomes a `[project]` run error; raw rows are not touched

**Gotchas:**

- Missing values (`--`, 204, null) are stored as NULL, never 0. Partial writes merge by column, so HRV never erases resting HR
- Body battery high/low and SpO₂ are not stored: nothing on the screens needs them. Body battery is kept as charged/drained only
- Activity payloads vary by sport (96 keys for a run, 73 for a swim). Only `garminId` is required
- Units verified against stored responses: `distance` is metres, `duration` is seconds, HR zone times are seconds
- `npm run project -- --days 30` (or `--from`/`--to`) re-projects stored raw rows. It uses `createDb` directly, not `getDb()`, because `getDb` imports `server-only`
- `vo2max_reading` is unique per day, so the converter stores only the `generic` sport key. Storing one row per sport would need the unique index changed to `(date, sport)`
- Coach output tables (signals, briefings) are not in this change

## GC-12: Metrics service (baselines, load, readiness, signals)

**Added:** `src/metrics/`, a pure bottom layer with no database, Garmin or UI imports. `computeMetrics(input)` returns baselines (7-day mean before a day, minimum 4 samples), acute/chronic training load (7-day sum over 28-day total / 4, bands at 0.8 / 1.3 / 1.5), a 0-100 weighted readiness score with every input and weight returned, and watch signals (`rhr_up`, `hrv_down`, `rhr_up_hrv_down`, `load_spike`, `sleep_short`). Thresholds and weights live in `READINESS_CONFIG` and `SIGNAL_CONFIG`.

**Gotchas:**

- Readiness and signals are first-guess values, not validated on real data. Retune in the config objects only
- Baselines and trends exclude the day being judged. Signal baselines end before the judged window
- `asOf` is always passed in. The module never reads the clock, so DST and time-zone issues stay out of it
- Activities must be grouped by local day by the caller
- Missing loads count as `missingLoad`, not 0
- Every date goes through `src/metrics/dates.ts`, which throws a `RangeError` on anything that is
  not a real `YYYY-MM-DD` day. One bad string aborts the whole `computeMetrics` call: fail-loud is
  intended for a pure layer, so the mapping layer that feeds it (Garmin rows to `DailyPoint`,
  activities grouped by local day) must validate and normalise dates before calling in
- Not wired into the UI or sync yet. The mock screens still show sample data

## GC-33: Mock screens (Today, Plan, Trends)

**Added:**

- Today (`/`): readiness hero, overnight metrics, signals, resting HR chart, all from `src/mock/screens.ts`
- Plan (`/plan`): week strip driven by `?day=`, suggested swap, selected-day card, week load bars
- Trends (`/trends`): range picker driven by `?range=7D|30D|90D|1Y`, HRV, VO₂max, training load, resting HR, activities
- `src/components/chart-geometry.ts`: pure SVG geometry for line and bar charts (unit-tested)
- `src/components/mock-charts.tsx`, `mock-ui.tsx`: server-rendered charts and card chrome, no client JS
- Tab bar enables Plan and Trends. Coach stays disabled until GC-12.

**Gotchas:**

- Mock data lives in `src/mock/`, not `fixtures/`: `fixtures/` is gitignored for personal exports, and the ticket's `test/fixtures/` path does not exist here
- Plan and Trends still say "Sample data" in the footer. Today reads real data since GC-14, through the GC-29 tables and the GC-12 calculations (`src/metrics/`). Plan and Trends follow the same route in their own tickets
- Filter state is in the URL (`?day=`, `?range=`), so the screens stay server components
- The mockup's "212 min" week header does not match its own day data (270 min). The screen computes totals from the days

## GC-35: Refactoring according to linters

**Added:**

- ESLint guardrails in `eslint.config.mjs`: client boundary (no `src/garmin`, `src/db`, `src/auth` imports from `'use client'`), `GARMIN_*` env reads only in `src/garmin/index.ts`, no `console.*` of tokens or payloads
- dependency-cruiser layer rules (`.dependency-cruiser.cjs`, `npm run arch`)
- gitleaks secret scan (`.gitleaks.toml`), privacy guard (`scripts/guard-privacy.sh`) on pre-commit and pre-push, Dependabot config
- knip unused-code gate, Drizzle drift check (`npm run db:check`), `format:check` and `next build` in the checks
- `npm run verify` is the single definition of done; `docs/definition-of-done.md` is the solo checklist
- `graphify-out/` excluded from git, Prettier, ESLint and knip

**Gotchas:**

- `test:ci` must pass `--coverage`, otherwise the coverage thresholds are not enforced
- Mutation (Stryker) is not part of `verify`; run it with `npm run mutation`
- `knip.json` ignores the `gitleaks` binary because it is a Homebrew binary, not an npm dependency
- Enrollment token travels in a query string; exclude query strings from any access log (see GC-7)

## GC-36 (key rejection): Notice a dead Garmin key from Garmin's 401

**Added:**

- `GarminKeyInvalidError` (`src/garmin/client.ts`): a 401 on the token exchange only. A 401 on a data call stays a plain `GarminApiError`.
- `sync_run.errorCode` (`keyInvalid`), migration `0003_gc36_sync_run_error_code`. Nullable, so existing rows stay null.
- A `keyInvalid` run stops at once (no retry), with a fixed message that never carries the key.
- Scheduled pulls back off after consecutive rejections: `min(6h * 2^(n-1), 24h)` (`src/sync/key-backoff.ts`). Only slot fires are gated, not the startup catch-up. Manual pulls are not gated.
- Today banner shows "Garmin rejected the key" while the streak is active. Clears after the next successful pull.

**Gotchas:**

- The gate is checked on slot fires only. A catch-up after a restart still runs once.
- Manual refresh stays allowed while `keyInvalid`. The typed-date 409 (`keyExpired`) is unchanged.

## GC-36: Coverage floors and on-demand mutation testing

**Added:** per-directory Jest coverage floors (`src/garmin`, `src/db`, `src/sync`, plus a global floor for the rest) set at the measured baseline, and Stryker 10 (`npm run mutation`, config in `stryker.config.mjs`) targeting the Garmin client and sync backoff/slots. `.graphifyignore` keeps health data and generated output out of the knowledge graph.

**Gotchas**

- Mutation testing is not part of `verify`. Stryker copies the repo into `.stryker-tmp/`; ESLint, Prettier and Jest ignore that folder. Without the ignores, lint reported about 690 false errors from the sandbox copies.
- `.stryker-tmp/`, `.stryker-cache/` and `reports/` are gitignored.
- Floors are baselines, not the 80% target. Raise them as tests land.

## GC-10: Garmin key expiry banners

**Added:**

- `src/you/key-expiry.ts`: `keyExpiry(expiresOn, today)` classifies the key as `unknown`, `ok`, `expiring` (≤ 14 days, `KEY_EXPIRY_WARN_DAYS`) or `expired`. A key is still valid on its expiry day. `parseKeyExpiry` validates input (`null` clears it).
- The expiry date is stored in `settings` as `garmin.keyExpiresOn` (YYYY-MM-DD). No migration.
- You screen: the Garmin key row shows days left and a date field (`KeyExpiryForm`, action `setKeyExpiry` on `POST /api/you`).
- Today: `KeyBanner` (`src/components/key-banner.tsx`) shows the amber expiring warning, or the rose expired alert with renewal steps. Today is now request-time (`connection()`), so the banner is never frozen at build time.
- `POST /api/sync` returns 409 `{error: "keyExpired"}` once the key date has passed, so no pull runs with a dead key.

**Gotchas:**

- Garmin's API does not report key expiry. The FAQ says the key is created with a 30, 90, 180 or 365 day lifetime, and Garmin emails about a week before. The 24 h Bearer token is not the key's lifetime, so the date has to be typed in from Garmin Connect (`connect.garmin.com/app/settings/personalApiToken`).
- Expiry is a manual date, so a key revoked early still shows as valid. A 401 from the token exchange is the only signal for that, and it is not handled by this ticket.
- The 409 guard compares against local today, using the same `localDay` as the You screen.

## GC-28 and GC-25: You screen (feeling, niggles, goal, slots, sync)

**Added:**

- Migration `0002_gc28_you_profile`: `daily_checkin` (one row per day), `niggle` (open until `resolvedOn`), `goal` (one active), `training_slot` (weekday 1-7, HH:MM)
- `youProfileRepo` in `src/db/repos/you-profile.ts`: validates input, throws `ProfileInputError` with the field name only
- `src/you/state.ts` loader (`getYouState`) and `/you` page with sections: Today, Niggles, Goal, Training slots, Data, Security, disclaimer
- `POST /api/you` with actions `feeling`, `addNiggle`, `resolveNiggle`, `setGoal`. Guarded like `/api/sync` (session, cross-site origin, validation)
- Bottom tab bar (`src/components/tab-nav.tsx`). Today and You are live, Plan, Trends and Coach are disabled until their tickets land

**Gotchas:**

- Not added in GC-28: `garmin_profile`, schedule settings and `garmin_key_status`. The key expiry came in GC-10, stored as a setting rather than a table.
- Pull times on the screen come from GC-9 (UTC 09:30, 18:00, 23:30), shown in local time. The mockup's 06:30/12:00/21:00 are not used.
- Client code must not import `src/db`. Feeling options are kept in `src/you/format.ts` and must match `FEELINGS` in `src/db/schema.ts`.
- Auto-lock is 60 minutes (raised from 5 so the session does not relogin so fast), shown as text on the screen. Changing it means editing `AUTO_LOCK_MINUTES`.

## GC-7: Login gate

**Added:** passkey-only login (Face ID) with Better Auth 1.7 + `@better-auth/passkey`. `src/auth/` (config, enrollment tokens, gate rules, login status), `src/proxy.ts` (gate on every route), `/login`, `/enroll`, `/api/auth/[...all]`, `LockControls` (Lock now + 5 min idle lock), `npm run auth:enroll`. Auth tables live in `src/db/auth-schema.ts` (migration `0001`), separate from `settings`.

**Setup:** set `BETTER_AUTH_SECRET` (32+ random chars, `openssl rand -base64 32`) in `.env`. `APP_ORIGIN` defaults to `http://localhost:3344`. First device: run `npm run auth:enroll`, open the printed link, approve Face ID.

**Gotchas**

- The passkey is bound to the RP ID (hostname). `localhost` passkeys do not work on another hostname; change `APP_ORIGIN` and re-enroll. Browsers treat `http://localhost` as secure, so no certificate is needed in dev.
- No sign-up or password routes. The only way to add a credential is an enrollment link (hash stored, 15 min, single use) or an existing session.
- Enrollment token is kept out of the page load: it sits in the URL fragment (`/enroll#token`), which browsers never send to the server. The passkey client then sends it as a query string (`?context=<token>`) to `/api/auth/passkey/generate-register-options`, so it does appear in that request URL. Any access log or reverse-proxy log that records query strings would hold it. Limits: single use, 15 min expiry, hash-only storage. If a reverse proxy is added, exclude query strings from its access log.
- Passkey endpoints are rate-limited (20 requests per 60 s per client, `PASSKEY_RATE_LIMIT`). Better Auth enables its limiter only in production by default, so it is set explicitly in `config.ts`. The limiter keys on client IP; behind a proxy, configure `advanced.ipAddress` or all clients share one bucket.
- Expired enrollment tokens are deleted each time `npm run auth:enroll` runs.
- The dev script pins port 3344. `APP_ORIGIN` must include the port actually served: the origin check uses the full origin, so a different port fails. The RP ID is the hostname only. (300 s) slid forward by activity. `cookieCache` is off so Lock now revokes at once.
- `proxy.ts` fails closed. Route handlers must still call `requireSession(request)` (see `/api/sync`).
- `cacheComponents` is on: no `export const dynamic`; request-time reads go inside `<Suspense>`.
- Jest needs the ESM-only auth packages in `transformIgnorePatterns` (`jest.config.js`).
- Not tested here: a real Face ID ceremony on a device. Verified by unit tests and a live gate check only.

## GC-9: Sync job (scheduled pulls + manual refresh)

**Added:**

- `src/sync/`: pull specs per Garmin kind (`pull.ts`), retry/backoff (`backoff.ts`), run service with single in-flight guard (`run.ts`), scheduler with catch-up (`scheduler.ts`), slots 09:30 / 18:00 / 23:30 local (`slots.ts`), status for the banner (`status.ts`)
- `src/instrumentation.ts` starts the scheduler once per server process (skipped when `GARMIN_CONNECT_API_KEY` is unset)
- `GET /api/sync` (state, last run, last success, next pull) and `POST /api/sync` (manual refresh, 202 / 409 / 400)
- `syncRunRepo.interruptRunning()` and `syncRunRepo.lastSuccess()`
- Synthetic-data tests in `src/sync/__tests__/sync.test.ts`

**Gotchas:**

- Runs left `running` by a restart are marked `error: interrupted` at startup
- Default window is the last 3 days (Garmin revises recent data); range calls are chunked to 90 days
- Slots are UTC (09:30, 18:00, 23:30 UTC), but the days pulled come from the server's local calendar. On a non-UTC host the pull window shifts by the timezone offset
- Windows run newest-first, so recent days are stored before older ones. A 429 that survives retries stops the run and leaves only the oldest days of that kind for the next run
- Activity lists stop after 20 pages (2000 entries). Hitting that cap records a run error
- `Retry-After` from Garmin, when sent, replaces the computed backoff delay
- Pull kinds beyond those verified in `docs/garmin-api.md` are not yet checked against real responses

## GC-8: Garmin client (token exchange and typed fetchers)

**Added:**

- 22 offline tests (stub fetch, synthetic data)
- `src/garmin/client.ts`: `createGarminClient()` with `GarminClient` methods for each verified endpoint
- Token: `ApiKey` exchange → raw JWT, cached 24 h minus 10 min, one shared in-flight exchange, re-exchange once on 401
- Dates are `Date` objects read as local calendar days (`formatDay()` → `YYYY-MM-DD`); methods are `async`
- Host guard: HTTPS and `personal.connectapi.garmin.com` only, checked in the default transport and on every URL
- `GarminApiError` carries status and path, never the response body or key
- Offline tests with a stub fetch (no real key or health data)

**Gotchas:**

- Weight `latestWeight.weight` is grams, not kg
- `hrvDay()` returns `null` on 204 (no data for that day)

## GC-6: Database Foundation (async SQLite + Drizzle)

**Added:**

- `src/db/` module with schema, client factory, migration runner
- Async `@libsql/client` driver (preserves event loop)
- Drizzle ORM with SQLite schema (migration path to Postgres)
- ULID monotonic IDs for all tables
- Three base tables: raw_json, sync_run, settings
- Typed repository layer (rawJsonRepo, syncRunRepo, settingsRepo)
- In-memory test helper (`createTestDb()`)
- Migration generation with `npm run db:generate`
- 6 synthetic-data tests in `src/db/__tests__/repos.test.ts`

**Configuration:**

- Dev server fixed on port 3344 (`npm run dev`)
- Drizzle config in `drizzle.config.ts`
- Migrations stored in `drizzle/`
- `/data/` gitignored (local SQLite database)

## GC-15: Weather-aware today's options

**Added:**

- Migration `0007_panoramic_wolfpack` with `weather_day` (one row per local day: min/max °C, precip mm and %, max wind km/h, `fetchedAt`). `src/db/repos/weather-day.ts`: `upsert`, `range`, `latestFetchedAt`.
- Setting `weather.location` (label, lat, lon). Set on the You screen, with a Weather section and a Save location form. Empty clears it, and weather is then off.
- `src/weather/`: `client.ts` (Open-Meteo `/v1/forecast`, host allowlist, 5 s timeout, strict parse), `refresh.ts` (`refreshWeather`: no location is a no-op), `schedule.ts` (fetch times are sync slots minus 1 h: 08:30, 17:00, 22:30 UTC), `index.ts` (`startWeatherScheduler`, started from `instrumentation.ts` before and independent of the Garmin key).
- `src/plan/recommend/weather.ts`: `WEATHER_CONFIG` (wet at 1 mm or 60%, wind at 40 km/h), `classifyDay` (dry / wet / extreme, with causes and evidence).
- `todayOptions` takes the forecast. Wet or extreme today: indoor families first, outdoor ranked lower with "Outdoor, ranked lower." Dry today before a wet tomorrow: outdoor options first. Weather is a first ranker over candidates the ceiling already filtered, so it never raises the ceiling. No forecast gives the same output as before.
- `src/sync/slots.ts` and `scheduler.ts` take an optional slot list. Sync defaults are unchanged.
- Correction (GC-57): the Save location form above was later removed. Place search is now the only way to set the location (see "You screen: place search" and "manual coordinates removed" at the top).

**Gotchas:**

- Indoor and outdoor are decided per family. `run` includes treadmill runs, so they are demoted on a wet day. Swim is neutral.
- Explore is picked from the catalog with the weather indoor/outdoor preference as a soft filter (`explore.ts`, `state.ts`): if no entry within the ceiling matches, the preference is ignored.
- A forecast older than 24 h counts as missing.
- Thresholds are first guesses in `WEATHER_CONFIG`; temperature and rain on/off come from `weather.limits`.

## GC-4: Charting library and hosting spike (decision only)

**Decided:**

- Charting: uPlot for now (D14). Smallest bundle; no touch tooltip or touch zoom, which the trend overview does not need. Recharts is the switch if tap readouts become a requirement.
- Hosting: EU VPS with a public IP and HTTPS through a reverse proxy (D15). Provisional until the Garmin agreement is read.

**Not done:** no `uplot` dependency added and no chart built. Both wait on owner approval.

**Gotchas:**

- Research notes are in `research_notes/Charting library and hosting choice/` (untracked). The report is in `reports/`.
- Bundle sizes are from a local esbuild build, not a Next production build.

## Mutation speed-up (perTest, incremental, scoped pre-commit)

- `coverageAnalysis: 'perTest'`: each mutant runs only the tests that cover it (was `off`: ~185 tests per mutant). Needs Stryker's wrapped Jest environments, so `jest.stryker.config.mjs` uses `@stryker-mutator/jest-runner/jest-env/node` and `scripts/stryker-sandbox-prep.mjs` (Stryker `buildCommand`, sandbox copy only, refuses to run elsewhere) rewrites `@jest-environment` docblocks to the wrapped variants.
- `incremental: true` (cache in `.stryker-cache`): unchanged mutants and tests are reused. `--force` rebuilds.
- `scripts/stryker-ignorer.mjs` ignores mutants inside JSX attributes and `cn/clsx/cva/twMerge` calls (presentation only).
- `npm run mutation` = full (pre-push via `verify`); `npm run mutation:changed` = changed `src` files vs HEAD (staged + unstaged) (pre-commit, after the cheap gates).
- Measured on `src/plan/library`: 322 mutants, 4 min cold (was ~4.5 s per mutant), 24 s on incremental rerun.
