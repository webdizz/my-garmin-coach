# GC-49: Hard-session spacing and reset day (design)

## Intent

Unlock `hard` intensity (IWT, threshold) only when at least 3 days have passed since the last
hard session AND yesterday was not an impact day. Protects joints and recovery after a hard
or high-cadence run.

## What already exists

`src/plan/recommend/ceiling.ts` (GC-39, GC-48) is a pure function. Every rule only lowers the cap.

- A hard session 0-1 days ago caps at `easy`; 2 days ago caps at `moderate`. So `hard` is already
  locked until 3 days have passed. **The spacing half of GC-49 is already done.**
- GC-48 flushes to `easy` after 3 consecutive impact days (run with cadence above 145 spm).
- Nothing yet reacts to a single impact day yesterday. This is the gap.

## Decisions

- Garmin has no IWT activity type. IWT arrives as run or walk. So the gate keys on the existing
  HR-derived `intensity === 'hard'`, not on activity type (user-confirmed).
- Cadence alone is a weak impact signal. GC-49 reuses the GC-48 impact definition unchanged;
  refining it with heart rate is out of scope.
- New rule: if yesterday was an impact day, cap at `moderate` (reset day). Lowers `hard` only.
  Cause: `impact day yesterday`. Evidence: yesterday's cadence. (My call: `moderate`, not `easy`,
  because only `hard` is gated and GC-48 already covers streaks.)
- Spacing is made explicit with `CEILING_CONFIG.hardSpacingDays = 3`, replacing the implicit
  `hardModerateDays + 1`. The cause text says "hard session in the last 3 days".
  Behaviour is unchanged. Existing tests stay green.
- Refactor: extract the impact-day set from `impactStreak` into a helper shared with the new rule.

## Goals

- `hard` allowed only if `days_since_last_hard >= 3` and yesterday was not an impact day.
- Reasons carry the numbers used (`days_since_hard_session`, cadence).

## Non-goals

- No change to impact definition, `CEILING_CONFIG` values or the UI.
- No new data or migration.
- No LLM work now.

## Future (not built now)

The user wants an LLM to propose workouts later, with this rule-based engine as the fallback.
Keeping the ceiling a pure function with structured `causes` and `reasons` lets the same ceiling
validate or clamp an LLM proposal. No extra work is needed for this now.

## Approaches

1. **Add one rule to `ceilingFor`** (chosen): smallest change, same contract.
2. Separate `hardGate()` function consumed by `ceilingFor`: more indirection for one rule. YAGNI
   until the LLM layer needs it.
3. Do nothing, since spacing already holds: leaves the impact-yesterday gap.

## Tests (TDD)

Add to the ceiling tests:

- Impact yesterday and no recent hard: max is `moderate`, cause present.
- Impact 2 days ago only: `hard` still allowed.
- Impact yesterday plus readiness `ready`: `moderate`.
- Non-run or missing cadence yesterday: no cap.
- Hard exactly 3 days ago and no impact yesterday: `hard` allowed.
- Hard 2 days ago: still `moderate` (regression).

Then `npm run verify`.
