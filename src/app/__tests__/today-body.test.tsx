/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import type { TodayState } from '@/today/state';
import { TONE_TEXT } from '@/components/mock-ui';
import { TodayBody } from '../today-body';

// Synthetic data only. Hand-built states, so the render is tested without the database.
const rhrValues = [
  52,
  53,
  51,
  null,
  54,
  53,
  52,
  52,
  51,
  52,
  53,
  54,
  52,
  52,
  51,
  52,
  53,
  52,
  52,
  51,
  52,
  52,
  53,
  52,
  52,
  51,
  52,
  53,
  54,
  52,
];

const full: TodayState = {
  asOf: '2030-03-10',
  dateLabel: 'Sunday 10 March',
  greeting: 'Good afternoon',
  sync: {
    state: 'ok',
    lastSuccessAt: '2030-03-10T09:31:00.000Z',
    nextPullAt: '2030-03-10T18:00:00.000Z',
  },
  readiness: {
    score: 72,
    label: 'good to train',
    reason: null,
    components: [
      { name: 'hrv', value: 48, baseline: 51, subScore: 88, weight: 0.4, evidence: [] },
      { name: 'rhr', value: 54, baseline: 52, subScore: 60, weight: 0.3, evidence: [] },
      { name: 'sleep', value: 7.2, baseline: null, subScore: 90, weight: 0.3, evidence: [] },
    ],
  },
  baselines: { hrv: null, rhr: null, sleep: null },
  load: { acute: 0, chronic: 0, ratio: null, band: null, missingLoad: 0, evidence: [] },
  signals: [
    {
      kind: 'rhr_up',
      severity: 'watch',
      value: 54,
      baseline: 52,
      evidence: [
        { metric: 'rhr', from: '2030-03-06', to: '2030-03-10', value: 54, unit: 'bpm', n: 5 },
      ],
      note: `Resting HR was up. ${INFORMATIONAL_NOTE}`,
    },
  ],
  tiles: {
    hrv: { value: 48, delta: -3 },
    sleep: { seconds: 25920, score: 81, deepSeconds: 5040 },
    rhr: { value: 54, delta: 2 },
    vo2max: { value: 52.1, sport: 'generic', date: '2030-03-05', delta30d: 1 },
    battery: { wake: null, gain: null },
    sleepTiming: { startMs: null, endMs: null, bedtimeDeltaMin: null, tone: 'neutral' },
  },
  rhr: { values: rhrValues, band: [51, 53], min: 46, max: 60 },
};

const empty: TodayState = {
  asOf: '2030-03-10',
  dateLabel: 'Sunday 10 March',
  greeting: 'Good morning',
  sync: { state: 'never', lastSuccessAt: null, nextPullAt: '2030-03-10T09:30:00.000Z' },
  readiness: {
    score: null,
    label: null,
    components: [],
    reason: 'Not enough data: 0 of 4 inputs available, need 2.',
  },
  baselines: { hrv: null, rhr: null, sleep: null },
  load: { acute: 0, chronic: 0, ratio: null, band: null, missingLoad: 0, evidence: [] },
  signals: [],
  tiles: {
    hrv: { value: null, delta: null },
    sleep: { seconds: null, score: null, deepSeconds: null },
    rhr: { value: null, delta: null },
    vo2max: { value: null, sport: null, date: null, delta30d: null },
    battery: { wake: null, gain: null },
    sleepTiming: { startMs: null, endMs: null, bedtimeDeltaMin: null, tone: 'neutral' },
  },
  rhr: { values: rhrValues.map(() => null), band: null, min: 0, max: 1 },
};

describe('TodayBody with stored data', () => {
  it('shows the readiness score, its inputs and a Why that cites them', () => {
    render(<TodayBody state={full} />);
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Readiness 72 of 100' })).toBeInTheDocument();
    expect(
      screen.getByText('HRV 48 ms is 6% under your 7-day baseline (51 ms).', { exact: false })
    ).toBeInTheDocument();
    expect(screen.getAllByText('7h12', { exact: false }).length).toBeGreaterThan(0);
  });

  it('shows the overnight tiles with their deltas', () => {
    render(<TodayBody state={full} />);
    expect(screen.getByText('▼ 3 ms vs baseline')).toBeInTheDocument();
    expect(screen.getByText('▲ 2 bpm vs baseline')).toBeInTheDocument();
    expect(screen.getByText('▲ 1 in 30 d')).toBeInTheDocument();
    expect(screen.getByText('score 81 · deep 1h24')).toBeInTheDocument();
  });

  it('shows the signal with its tag, evidence and the not-medical-advice note', () => {
    render(<TodayBody state={full} />);
    expect(screen.getByText('Resting HR trending up')).toBeInTheDocument();
    expect(screen.getByText('WATCH')).toBeInTheDocument();
    expect(screen.getByText('rhr 54 bpm')).toBeInTheDocument();
    expect(screen.getAllByText(INFORMATIONAL_NOTE, { exact: false }).length).toBeGreaterThan(0);
  });

  it('draws the 30-day resting HR chart labelled with its shaded baseline', () => {
    render(<TodayBody state={full} />);
    expect(screen.getByRole('img', { name: 'Resting HR, last 30 days' })).toBeInTheDocument();
    expect(screen.getByText(/shaded: your 7-day range/)).toBeInTheDocument();
  });

  it('renders the banner and footer slots', () => {
    render(<TodayBody state={full} banner={<p>Key banner slot</p>} footer={<p>Footer slot</p>} />);
    expect(screen.getByText('Key banner slot')).toBeInTheDocument();
    expect(screen.getByText('Footer slot')).toBeInTheDocument();
  });
});

describe('TodayBody body battery tile', () => {
  function withBattery(battery: { wake: number | null; gain: number | null }): TodayState {
    return { ...full, tiles: { ...full.tiles, battery } };
  }
  function tile(): HTMLElement {
    const card = screen.getByText('Body battery', { selector: 'p' }).parentElement;
    if (!card) throw new Error('no body battery tile');
    return card;
  }

  it('shows the wake level and the overnight gain', () => {
    render(<TodayBody state={withBattery({ wake: 98, gain: 64 })} />);
    expect(tile()).toHaveTextContent('98');
    expect(tile()).toHaveTextContent('at wake');
    expect(tile()).toHaveTextContent('▲ 64 overnight');
  });

  it('shows a drain as a down arrow, not a plus-minus', () => {
    render(<TodayBody state={withBattery({ wake: 80, gain: -5 })} />);
    expect(tile()).toHaveTextContent('▼ 5 overnight');
    expect(tile()).not.toHaveTextContent('+-5');
  });

  it.each([
    { wake: 80, gain: -5 },
    { wake: 98, gain: 64 },
  ])('keeps a neutral tone, no threshold colour, for %o', (battery) => {
    render(<TodayBody state={withBattery(battery)} />);
    const detail = tile().querySelectorAll('p')[2];
    expect(detail).toHaveClass(TONE_TEXT.neutral);
    expect(detail).not.toHaveClass(TONE_TEXT.ok);
    expect(detail).not.toHaveClass(TONE_TEXT.warn);
    expect(detail).not.toHaveClass(TONE_TEXT.bad);
  });

  it('shows a pending clock, not copy, when the gain is unknown', () => {
    render(<TodayBody state={withBattery({ wake: 98, gain: null })} />);
    expect(screen.getByRole('img', { name: 'Overnight gain pending' })).toBeInTheDocument();
    expect(tile()).not.toHaveTextContent('level at wake');
  });

  it('shows a dash and an empty-state line when there is no reading', () => {
    render(<TodayBody state={withBattery({ wake: null, gain: null })} />);
    expect(tile()).toHaveTextContent('—');
    expect(screen.getByText('No body battery for last night yet')).toBeInTheDocument();
  });
});

describe('TodayBody sleep timing tile', () => {
  const BED_MS = Date.UTC(2030, 2, 9, 23, 40);
  const WAKE_MS = Date.UTC(2030, 2, 10, 6, 55);
  const timed: TodayState = {
    ...full,
    tiles: {
      ...full.tiles,
      sleepTiming: { startMs: BED_MS, endMs: WAKE_MS, bedtimeDeltaMin: -12, tone: 'ok' },
    },
  };

  function tile(label: string): HTMLElement {
    const el = screen.getByText(label, { selector: 'p' });
    const card = el.parentElement;
    if (!card) throw new Error(`no tile for ${label}`);
    return card;
  }

  /** The big value line of a tile: the second paragraph, after the label. */
  function valueOf(card: HTMLElement): string | null {
    return card.querySelectorAll('p')[1].textContent;
  }

  it('shows the sleep timing as the fourth Overnight tile, after Sleep', () => {
    render(<TodayBody state={timed} />);
    const sleepTiming = tile('Sleep timing');
    expect(valueOf(sleepTiming)).toBe('7h15');
    expect(sleepTiming).toHaveTextContent('23:40–06:55');
    expect(sleepTiming).toHaveTextContent(
      'Time in bed from first to last timestamp; arrow compares bedtime with your usual.'
    );
    expect(sleepTiming).toHaveTextContent('▼ 12 min vs usual bedtime');
    const labels = Array.from(sleepTiming.parentElement?.children ?? []).map(
      (c) => c.querySelector('p')?.textContent
    );
    expect(labels).toEqual([
      'HRV',
      'Resting HR',
      'Sleep',
      'Sleep timing',
      'Body battery',
      'VO₂max',
    ]);
  });

  it('shows a dash and "No sleep timing" copy when there are no times', () => {
    render(<TodayBody state={empty} />);
    expect(tile('Sleep timing')).toHaveTextContent('—');
    expect(screen.getByText('No sleep timing for today yet')).toBeInTheDocument();
    expect(screen.queryByText(/Time in bed/)).not.toBeInTheDocument();
  });

  it('shows the times and "needs 4 nights" copy when the usual bedtime is not yet known', () => {
    render(
      <TodayBody
        state={{
          ...timed,
          tiles: {
            ...timed.tiles,
            sleepTiming: {
              startMs: BED_MS,
              endMs: WAKE_MS,
              bedtimeDeltaMin: null,
              tone: 'neutral',
            },
          },
        }}
      />
    );
    expect(tile('Sleep timing')).toHaveTextContent('23:40–06:55');
    expect(screen.getByText('Bedtime usual needs 4 nights')).toBeInTheDocument();
  });

  it('shows a lone bedtime as the value when today has no wake time', () => {
    render(
      <TodayBody
        state={{
          ...timed,
          tiles: {
            ...timed.tiles,
            sleepTiming: { startMs: BED_MS, endMs: null, bedtimeDeltaMin: -12, tone: 'ok' },
          },
        }}
      />
    );
    expect(valueOf(tile('Sleep timing'))).toBe('23:40');
    expect(screen.queryByText(/Time in bed/)).not.toBeInTheDocument();
    expect(screen.getByText('▼ 12 min vs usual bedtime')).toBeInTheDocument();
  });

  it('shows a lone wake time as the value when today has no bedtime', () => {
    render(
      <TodayBody
        state={{
          ...timed,
          tiles: {
            ...timed.tiles,
            sleepTiming: { startMs: null, endMs: WAKE_MS, bedtimeDeltaMin: null, tone: 'neutral' },
          },
        }}
      />
    );
    expect(valueOf(tile('Sleep timing'))).toBe('06:55');
  });
});

describe('TodayBody sleep timing fallback when end is not after start', () => {
  it('shows the range, not a duration, when end is before start', () => {
    const bed = Date.UTC(2030, 2, 10, 6, 55);
    const wake = Date.UTC(2030, 2, 9, 23, 40);
    render(
      <TodayBody
        state={{
          ...full,
          tiles: {
            ...full.tiles,
            sleepTiming: { startMs: bed, endMs: wake, bedtimeDeltaMin: null, tone: 'neutral' },
          },
        }}
      />
    );
    const card = screen.getByText('Sleep timing', { selector: 'p' }).parentElement as HTMLElement;
    expect(card.querySelectorAll('p')[1].textContent).toBe('06:55–23:40');
    expect(screen.queryByText(/Time in bed/)).not.toBeInTheDocument();
  });
});

describe('TodayBody sleep timing fallback on implausible span', () => {
  it.each([
    [
      'under a minute',
      Date.UTC(2030, 2, 9, 23, 40),
      Date.UTC(2030, 2, 9, 23, 40, 30),
      '23:40–23:40',
    ],
    ['over 24h', Date.UTC(2030, 2, 8, 23, 40), Date.UTC(2030, 2, 10, 6, 55), '23:40–06:55'],
  ])('shows the range, not a duration, for a span %s', (_n, bed, wake, range) => {
    render(
      <TodayBody
        state={{
          ...full,
          tiles: {
            ...full.tiles,
            sleepTiming: { startMs: bed, endMs: wake, bedtimeDeltaMin: null, tone: 'neutral' },
          },
        }}
      />
    );
    const card = screen.getByText('Sleep timing', { selector: 'p' }).parentElement as HTMLElement;
    expect(card.querySelectorAll('p')[1].textContent).toBe(range);
    expect(screen.queryByText(/Time in bed/)).not.toBeInTheDocument();
  });
});

describe('TodayBody degraded states', () => {
  it('labels every missing input and invents no number', () => {
    render(<TodayBody state={empty} />);
    expect(screen.getByRole('img', { name: 'Readiness not available' })).toBeInTheDocument();
    expect(screen.getByText('not enough data')).toBeInTheDocument();
    expect(
      screen.getByText('Not enough data: 0 of 4 inputs available, need 2.')
    ).toBeInTheDocument();
    expect(screen.getByText('No sync yet. The first pull fills this screen.')).toBeInTheDocument();
    expect(screen.getByText('No HRV for today yet')).toBeInTheDocument();
    expect(screen.getByText('No sleep recorded for today yet')).toBeInTheDocument();
    expect(screen.getByText('No resting HR for today yet')).toBeInTheDocument();
    expect(screen.getByText('No VO₂max reading yet')).toBeInTheDocument();
    expect(screen.getByText('No resting HR in the last 30 days.')).toBeInTheDocument();
    expect(screen.getByText(/Training load ratio not available yet/)).toBeInTheDocument();
    expect(screen.getByText(/No signals\./)).toBeInTheDocument();
  });

  it('marks inputs with no data as not weighted', () => {
    render(<TodayBody state={empty} />);
    expect(screen.getAllByText('no data yet · not weighted')).toHaveLength(4);
  });
});
