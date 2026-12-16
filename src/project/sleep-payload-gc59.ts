// Synthetic, anonymised sleep payload for GC-59 gate tests. Not real data.
//
// Conventions (confirmed in Stage 3-4 on real data, reproduced here synthetically):
// - calendarDate is the WAKE date (the UTC-getter date of sleepEndTimestampLocal).
// - *TimestampLocal are epoch ms shifted to local time: read with UTC getters,
//   the clock shows the local wall time.
// - *TimestampGMT are the true instants. Here the zone is a fixed UTC+01:00.
//
// Night: bedtime 23:40 on 2030-03-09, wake 06:55 on 2030-03-10 (span 7h15m),
// 15 min awake, so sleepTimeSeconds = 7h = 25200 s.
export const SLEEP_PAYLOAD_GC59 = {
  calendarDate: '2030-03-10',
  sleepStartTimestampLocal: 1899330000000,
  sleepEndTimestampLocal: 1899356100000,
  sleepStartTimestampGMT: 1899326400000,
  sleepEndTimestampGMT: 1899352500000,
  sleepTimeSeconds: 25200,
};
