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
    sleep: { seconds: 25920, score: 81, deepSeconds: 5040, deltaMin: null },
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
    sleep: { seconds: null, score: null, deepSeconds: null, deltaMin: null },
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
    expect(screen.getByText('score 81', { exact: false })).toBeInTheDocument();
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
    { wake: 98, gain: 64, tone: 'ok' as const },
    { wake: 80, gain: -5, tone: 'warn' as const },
    { wake: 80, gain: 0, tone: 'neutral' as const },
  ])('colours the overnight change by direction for %o', ({ tone, ...battery }) => {
    render(<TodayBody state={withBattery(battery)} />);
    expect(tile().querySelectorAll('p')[2]).toHaveClass(TONE_TEXT[tone]);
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

describe('TodayBody merged sleep tile', () => {
  const withDelta = (deltaMin: number | null): TodayState => ({
    ...full,
    tiles: { ...full.tiles, sleep: { ...full.tiles.sleep, deltaMin } },
  });

  function tile(): HTMLElement {
    const card = screen.getByText('Sleep', { selector: 'p' }).parentElement;
    if (!card) throw new Error('no sleep tile');
    return card;
  }

  it('shows duration, score and a duration arrow in one tile, warn when short', () => {
    render(<TodayBody state={withDelta(-55)} />);
    expect(tile()).toHaveTextContent('7h12');
    expect(tile()).toHaveTextContent('score 81');
    const detail = tile().querySelectorAll('p')[2];
    expect(detail).toHaveTextContent('▼ 55 min vs 7-day avg');
    expect(detail).toHaveClass(TONE_TEXT.warn);
  });

  it('is ok when longer than average', () => {
    render(<TodayBody state={withDelta(30)} />);
    expect(tile().querySelectorAll('p')[2]).toHaveClass(TONE_TEXT.ok);
  });

  it('has no separate Sleep timing tile', () => {
    render(<TodayBody state={withDelta(-55)} />);
    expect(screen.queryByText('Sleep timing')).not.toBeInTheDocument();
  });

  it('shows no comparison without a baseline', () => {
    render(<TodayBody state={withDelta(null)} />);
    expect(tile()).not.toHaveTextContent('vs 7-day avg');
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
    expect(screen.queryByText('Signals')).toBeNull();
    expect(screen.queryByText(/No signals\./)).toBeNull();
  });

  it('marks inputs with no data as not weighted', () => {
    render(<TodayBody state={empty} />);
    expect(screen.getAllByText('no data yet · not weighted')).toHaveLength(4);
  });
});
