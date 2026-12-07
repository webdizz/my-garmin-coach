export type HrvDay = { date: string; value: number | null };
export type HrvSeries = {
  days: HrvDay[];
  coverage: { withReadings: number; days: number };
  band: { low: number; high: number; n: number } | null;
  latest: { date: string; value: number } | null;
};
