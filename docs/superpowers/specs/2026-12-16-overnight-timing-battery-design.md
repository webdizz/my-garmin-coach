# Overnight: sleep timing and body battery (GC-59, GC-60)

## Intent

The Today screen's Overnight section shows how much you slept (duration, score, deep) but not
**when**, and not how well the night **recharged** you. Late or irregular bedtimes and a poor
overnight recharge are the two overnight signals the owner wants to see at a glance each morning.

## Goals

- **GC-59 Sleep timing tile:** last night's bedtime and wake time (`00:38–06:56`), with bedtime
  compared to your usual (the median bedtime of the previous 7 nights).
- **GC-60 Body battery tile:** body battery level at wake, and the overnight gain
  (level at wake minus level at sleep start).

## Non-goals

- No new charts. Trends keeps the long views.
- No change to readiness, signals or the Plan ceiling. These are display-only tiles.
- No thresholds or warnings on body battery (tone stays neutral). Add them later if wanted.
- The Resting HR chart on Today is not touched here.

## Constraints

- Values come from data already stored in `raw_json` (`sleep`, `body_battery`). No new Garmin calls.
- Projection stays idempotent and per-day (`src/project`). Typed columns go on `sleep_night`
  with a Drizzle migration each.
- Verified against real payloads (2026-12-14..16):
  - `sleepStartTimestampLocal` / `sleepEndTimestampLocal`: epoch ms shifted to local time, so
    UTC getters on them give local clock time.
  - `sleepStartTimestampGMT` / `sleepEndTimestampGMT`: real epoch ms.
  - `body_battery.bodyBatteryValuesArray`: `[gmtEpochMs, level][]`, sparse (a reading every
    few hours). Each payload covers one calendar day from 00:00.

## Approaches (body battery)

1. **Use `daily_metric.bodyBatteryCharged`.** Already stored. It is wrong after the morning
   because it includes daytime charging. Rejected.
2. **Read the level curve around the sleep window at projection time (picked).** Take the reading
   nearest sleep start and nearest wake, each within 90 min. The previous day's payload covers
   bedtimes before midnight. Store `bodyBatteryAtSleep` and `bodyBatteryAtWake` on `sleep_night`.
3. **Compute at request time from raw JSON.** No migration, but the Today screen would read
   `raw_json`, which it does not do today (it reads typed tables only). Rejected.

## Decided

- Bedtime "usual" = median of the previous 7 nights' bedtimes, needing at least 4 nights (the same
  4-of-7 rule as the HRV/RHR baselines). Minutes are counted from 12:00, so 23:50 and 00:20 are
  30 min apart and not 23 h.
- Later than usual is `warn`, earlier is `ok` (`deltaTone(delta, false)`).
- Tile order: HRV, Resting HR / Sleep, Sleep timing / Body battery, VO₂max.

## Left to the builder

- Copy for empty states, following the existing tiles ("No … for today yet").
