# GC-38: Plan library, workout templates from past activities (Phase A)

Task: **GC-38** (kanboard, priority high, status Todo). Part of the Plan "today's options" pivot in
`docs/plans/2026-11-30-plan-today-options.md`, Phase A. Phase A is pure logic with no UI.

## Summary

GC-38 builds a workout library from the user's own synced activities. Each template is a
sport family + intensity + duration bucket + Garmin training-effect label, with count, last done,
and median duration, distance, HR and load. Phase B (GC-39+) turns templates into today's options.
Nothing in this task changes the Plan screen.

## Facts checked

- Real `typeKey` values in the local DB: `trail_running` (15), `lap_swimming` (3), `strength_training` (2).
- All 20 synced activities have HR zones and training effect (`teAerobic`, `teAnaerobic`).
- `trainingEffectLabel` is present on all 20 raw `activities` payloads. Observed values:
  `AEROBIC_BASE`, `LACTATE_THRESHOLD`, `VO2MAX`, `RECOVERY`, `ANAEROBIC_CAPACITY`.
- Sync only uses the list endpoint (`src/sync/pull.ts`, `activitylist-service/.../search/activities`).
  No single-activity path exists, so every activity row gets `trainingEffectLabel` from the list payload.

## Decision

- **Include `te_label` in GC-38** (user decision, 2026-11-30). Store the Garmin label on the activity
  and use it in the template key. Trade-off: groups get thinner, so more templates drop below `count >= 2`
  until the 365-day backfill has run.

## Steps

1. **Schema and projection (`te_label`)**
   - Add nullable `teLabel: text()` to `activity` in `src/db/schema.ts`.
   - Generate migration `drizzle/0006_gc38_activity_te_label.sql` with `npm run db:generate`.
   - Add `teLabel` to `ActivityPatch` and `parseActivity` in `src/project/parse.ts`, read from
     `trainingEffectLabel`. Missing value gives `null`.
   - Add `teLabel` to `numericOnly`-style mapping in `src/db/repos/activity.ts` only if needed for upsert.
   - Parse tests cover: label present, label missing, label empty string.

2. **`src/plan/library/sport.ts`**: `sportFamily(typeKey)` maps Garmin `typeKey` to a family:
   `run` (`running`, `trail_running`, `treadmill_running`), `swim` (`lap_swimming`, `open_water_swimming`),
   `ride` (`cycling`, `road_biking`, `indoor_cycling`), `strength` (`strength_training`),
   `walk` (`walking`, `hiking`), `mobility` (`yoga`, `pilates`, `breathwork`), `other` for anything else.
   Unknown or null `typeKey` returns `null` and the activity is excluded from the library.
   Trail running maps to `run` and hiking maps to `walk`, so `trail_run` and `hike` never occur as families.
   Yoga, pilates and breathwork share the `mobility` family on purpose: they are low-load sessions that
   the "rest" ceiling can still offer (see Phase B).

   Labels (`name.ts`): `Short`, `Long` or no word for medium bucket, then intensity, then family, e.g.
   "Short easy run · 25 min". Two templates can still share a label (for example a 28 min and a 31 min
   easy run both read "Easy run · 30 min"), so `templateLabels` adds the Garmin TE label
   ("(aerobic base)"), then a `#n` suffix if needed. The Phase B options UI must use `templateLabels`, not
   `templateLabel`, for a whole list.

3. **`src/plan/library/classify.ts`**
   - `intensityOf(activity)` returns `easy | moderate | hard | null`.
     - Zones first: `hard` if Z4+Z5 share >= 20%, `moderate` if Z3+ share >= 30%, else `easy`.
     - Else TE: `hard` if `teAnaerobic >= 2.0` or `teAerobic >= 4.0`, `moderate` if `teAerobic >= 3.0`, else `easy`.
     - `null` when neither zones nor TE are available.
   - `durationBucket(seconds)`: `short` (< 30 min), `medium` (30–75 min), `long` (> 75 min).
   - Thresholds live in `CLASSIFY_CONFIG`, matching `READINESS_CONFIG` style.

4. **`src/plan/library/library.ts`**: `buildLibrary(activities, asOf)`
   - Window: 365 days up to `asOf` (`MAX_DAYS` in `src/sync/run.ts`).
   - Group by `family + intensity + durationBucket + teLabel`.
   - Each template: `key`, `family`, `intensity`, `bucket`, `teLabel`, `count`, `lastDone`,
     median `durationS`, median `distanceM`, median `avgHr`, median `trainingLoad`, `sampleActivityIds`.
   - Drop groups with `count < 2`.
   - Median handles both odd and even counts.

5. **`src/plan/library/name.ts`**: `templateLabel(t)` gives human labels, e.g. "Easy run · 45 min",
   "Long ride · 2 h", "Hard swim · 40 min · Z4–5 22%". Label uses `teLabel` only if it reads well;
   otherwise it is left out of the label and kept in the key.

6. **Tests** in `src/plan/library/__tests__/`, synthetic data only (no real health data, per AGENTS.md).
   - Threshold boundaries, each on both sides: zone share 19.99% / 20%, 29.99% / 30%; TE 1.99 / 2.0,
     3.99 / 4.0, 2.99 / 3.0; duration 29:59 / 30:00, 75:00 / 75:01.
   - Unknown or null `typeKey`; missing zones, TE, or duration; `count 1` vs `count 2`;
     median for odd and even counts; 365-day window edge; `teLabel` splits groups.

7. **Docs**: add a GC-38 entry to `docs/changes.md` with the `te_label` gotcha (thin groups until backfill).

## Risks

- **Thin library.** 20 activities today. With `teLabel` in the key, most templates drop until the
  365-day backfill runs. Mitigation: Phase B falls back to explore/rest options when the library is empty.
- **Wrong intensity for sports without HR zones.** Such activities can get `null` or a TE-only guess.
  Phase B must never offer them on low-readiness days.
- **Thresholds are starting values.** Tune `CLASSIFY_CONFIG` on real data after Phase B.

## Done means

- Steps 1–7 implemented on a branch, `npm run verify` passes (format, lint, typecheck, test:ci coverage,
  knip, arch, db:check, secrets, Stryker mutation >= 79%).
- Kanboard: `start GC-38` before changing files, `finish GC-38 --comment "<summary>"` when done.

## Open questions

None blocking.
