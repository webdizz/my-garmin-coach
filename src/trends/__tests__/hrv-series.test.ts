import { buildHrvSeries } from '../hrv-series';

// Synthetic inline rows only. "to" is 2026-12-05; to-27 is 2026-11-08, to-28 is 2026-11-07.
const TO = '2026-12-05';
const YEAR_FROM = '2025-12-06';

describe('buildHrvSeries', () => {
  it('365-day series with gaps keeps length 365; missing and NULL indices are null; other values intact', () => {
    const series = buildHrvSeries({
      from: YEAR_FROM,
      to: TO,
      // Out of order on purpose: output must still be oldest first.
      rows: [
        { date: '2026-12-05', hrvLastNight: 60 },
        { date: '2025-12-16', hrvLastNight: null }, // index 10, NULL
        { date: '2025-12-06', hrvLastNight: 50 }, // index 0
        { date: '2025-12-26', hrvLastNight: null }, // index 20, NULL
        { date: '2025-12-07', hrvLastNight: 52 }, // index 1
      ],
    });

    expect(series.days).toHaveLength(365);
    expect(series.days[0]).toEqual({ date: '2025-12-06', value: 50 });
    expect(series.days[1]).toEqual({ date: '2025-12-07', value: 52 });
    expect(series.days[10]).toEqual({ date: '2025-12-16', value: null });
    expect(series.days[20]).toEqual({ date: '2025-12-26', value: null });
    expect(series.days[2]).toEqual({ date: '2025-12-08', value: null }); // missing row
    expect(series.days[364]).toEqual({ date: TO, value: 60 });
  });

  it('coverage: 30 readings over a 365-day range gives { withReadings: 30, days: 365 }', () => {
    const rows = [];
    for (let i = 0; i < 30; i++) {
      // 2025-12-06 .. 2026-01-04, all within the range.
      const d = new Date(2025, 11, 6 + i, 12);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      rows.push({ date, hrvLastNight: 45 });
    }

    const series = buildHrvSeries({ from: YEAR_FROM, to: TO, rows });

    expect(series.coverage).toEqual({ withReadings: 30, days: 365 });
  });

  it('reading dated to − 28 is excluded from band; nulls excluded', () => {
    const rows: { date: string; hrvLastNight: number | null }[] = [
      { date: '2026-11-07', hrvLastNight: 1000 }, // to-28: must not count
      { date: '2026-11-22', hrvLastNight: null }, // to-13: NULL, must not count
    ];
    // 14 constant readings from to-27 (2026-11-08) to to-14 (2026-11-21).
    for (let d = 8; d <= 21; d++) {
      rows.push({ date: `2026-11-${String(d).padStart(2, '0')}`, hrvLastNight: 50 });
    }

    const series = buildHrvSeries({ from: '2026-11-07', to: TO, rows });

    expect(series.band).toEqual({ low: 50, high: 50, n: 14 });
  });

  it('mean and sample SD of the 28-day window match hand-computed values', () => {
    // 14 values 40..53: mean 46.5, sum of squared deviations 227.5,
    // sample variance 227.5 / 13 = 17.5, sample SD = sqrt(17.5) ≈ 4.18330.
    const rows: { date: string; hrvLastNight: number | null }[] = [];
    for (let k = 0; k < 14; k++) {
      rows.push({ date: `2026-11-${String(8 + k).padStart(2, '0')}`, hrvLastNight: 40 + k });
    }

    const series = buildHrvSeries({ from: '2026-11-08', to: TO, rows });

    expect(series.band?.n).toBe(14);
    expect(series.band?.low).toBeCloseTo(46.5 - Math.sqrt(17.5), 4);
    expect(series.band?.high).toBeCloseTo(46.5 + Math.sqrt(17.5), 4);
  });

  it('13 readings gives band null; 14 gives band with n = 14', () => {
    const thirteen: { date: string; hrvLastNight: number | null }[] = [];
    for (let d = 8; d <= 20; d++) {
      thirteen.push({ date: `2026-11-${String(d).padStart(2, '0')}`, hrvLastNight: 50 + d });
    }
    const fourteen = [...thirteen, { date: '2026-11-21', hrvLastNight: 70 }];

    const withThirteen = buildHrvSeries({ from: '2026-11-08', to: TO, rows: thirteen });
    const withFourteen = buildHrvSeries({ from: '2026-11-08', to: TO, rows: fourteen });

    expect(withThirteen.band).toBeNull();
    expect(withFourteen.band?.n).toBe(14);
  });

  it('latest is the most recent non-null reading in [from, to]; null when none', () => {
    const series = buildHrvSeries({
      from: '2026-11-20',
      to: TO,
      rows: [
        { date: '2026-12-03', hrvLastNight: 55 },
        { date: '2026-11-25', hrvLastNight: 60 },
        { date: '2026-12-04', hrvLastNight: null },
      ],
    });
    expect(series.latest).toEqual({ date: '2026-12-03', value: 55 });

    const none = buildHrvSeries({
      from: '2026-11-20',
      to: TO,
      rows: [{ date: '2026-12-04', hrvLastNight: null }],
    });
    expect(none.latest).toBeNull();
  });

  it('zero readings: withReadings 0, latest null, band null', () => {
    const series = buildHrvSeries({ from: YEAR_FROM, to: TO, rows: [] });

    expect(series.coverage).toEqual({ withReadings: 0, days: 365 });
    expect(series.latest).toBeNull();
    expect(series.band).toBeNull();
    expect(series.days.every((d) => d.value === null)).toBe(true);
  });
});
