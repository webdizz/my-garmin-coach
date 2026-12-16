/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { TONE_TEXT } from '@/components/mock-ui';
import { INFORMATIONAL_NOTE } from '@/metrics/signals';
import { formatBpm, formatHoursMinutes, formatMs, deltaTone } from '@/today/format';
import type { TodayState } from '@/today/state';
import { whyText } from '@/today/why';
import { formatLocal } from '@/you/format';
import { TodayBody } from '../today-body';

// Synthetic data only. Hand-built states that pin each branch of the Today body.
const RING_LENGTH = 2 * Math.PI * 34;
const RHR_VALUES = [52, 53, null, 54, 52];

function base(over: Partial<TodayState> = {}): TodayState {
  return {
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
      reason: 'Not enough data',
      components: [
        { name: 'hrv', value: 48, baseline: 51, subScore: 88, weight: 0.4, evidence: [] },
        { name: 'rhr', value: 54, baseline: 52, subScore: 60, weight: 0.3, evidence: [] },
        { name: 'sleep', value: 7.2, baseline: null, subScore: 90, weight: 0.3, evidence: [] },
      ],
    },
    baselines: { hrv: null, rhr: null, sleep: null },
    load: { acute: 0, chronic: 0, ratio: null, band: null, missingLoad: 0, evidence: [] },
    signals: [],
    tiles: {
      hrv: { value: 48, delta: -3 },
      sleep: { seconds: 25920, score: 81, deepSeconds: 5040 },
      rhr: { value: 54, delta: 2 },
      vo2max: { value: 52.1, sport: 'generic', date: '2030-03-05', delta30d: 1 },
      battery: { wake: null, gain: null },
      sleepTiming: { startMs: null, endMs: null, bedtimeDeltaMin: null, tone: 'neutral' },
    },
    rhr: { values: RHR_VALUES, band: [51, 53], min: 46, max: 60 },
    ...over,
  } as TodayState;
}

function dashOf(): string | null {
  const ring = document.querySelector('circle[stroke="#c4f24a"]');
  return ring?.getAttribute('stroke-dasharray') ?? null;
}

describe('TodayBody sync and readiness header', () => {
  it.each([
    ['never', 'NO SYNC'],
    ['running', 'SYNCING'],
    ['ok', 'SYNCED'],
    ['error', 'SYNC FAILED'],
  ] as const)('tags a %s sync as %s', (state, label) => {
    render(
      <TodayBody
        state={base({
          sync: { state, lastSuccessAt: null, nextPullAt: '2030-03-10T18:00:00.000Z' },
        })}
      />
    );
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('says when the last pull happened, or that there has been none, and when the next one is due', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(
      screen.getByText(
        `Pulled ${formatLocal('2030-03-10T09:31:00.000Z')} · next pull ${formatLocal('2030-03-10T18:00:00.000Z')}`,
        { exact: false }
      )
    ).toBeInTheDocument();
    unmount();

    render(
      <TodayBody
        state={base({
          sync: { state: 'never', lastSuccessAt: null, nextPullAt: '2030-03-10T09:30:00.000Z' },
        })}
      />
    );
    expect(screen.getByText('Not pulled yet', { exact: false })).toBeInTheDocument();
  });

  it('shows the first-sync hint only before any sync has run', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(screen.queryByText(/No sync yet/)).toBeNull();
    unmount();
    render(
      <TodayBody
        state={base({
          sync: { state: 'never', lastSuccessAt: null, nextPullAt: '2030-03-10T09:30:00.000Z' },
        })}
      />
    );
    expect(screen.getByText('No sync yet. The first pull fills this screen.')).toBeInTheDocument();
  });

  it('draws the readiness ring to the score, as a fraction of its circumference', () => {
    render(<TodayBody state={base()} />);
    expect(dashOf()).toBe(`${((72 / 100) * RING_LENGTH).toFixed(1)} ${RING_LENGTH.toFixed(1)}`);
    expect(screen.getByRole('img', { name: 'Readiness 72 of 100' })).toBeInTheDocument();
  });

  it('draws an empty ring and shows an em dash when there is no readiness score', () => {
    render(
      <TodayBody
        state={base({
          readiness: { score: null, label: null, reason: 'Not enough data', components: [] },
        })}
      />
    );
    expect(dashOf()).toBe(`0.0 ${RING_LENGTH.toFixed(1)}`);
    expect(screen.getByText('—', { selector: 'p.text-\\[56px\\]' })).toBeInTheDocument();
  });

  it('colours the readiness label by its tone and says "not enough data" with no label', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(screen.getByText('good to train')).toHaveClass(TONE_TEXT.ok);
    unmount();

    const { unmount: again } = render(
      <TodayBody
        state={base({
          readiness: {
            score: 40,
            label: 'take it easy',
            reason: null,
            components: [],
          },
        })}
      />
    );
    expect(screen.getByText('take it easy')).toHaveClass(TONE_TEXT.warn);
    again();

    render(
      <TodayBody
        state={base({
          readiness: { score: null, label: null, reason: 'Not enough data', components: [] },
        })}
      />
    );
    expect(screen.getByText('not enough data')).toHaveClass(TONE_TEXT.neutral);
  });

  it('explains the training-load ratio only while it is missing', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(screen.getByText(/Training load ratio not available yet/)).toBeInTheDocument();
    unmount();
    render(
      <TodayBody
        state={base({
          load: { acute: 300, chronic: 280, ratio: 1.07, band: null, missingLoad: 0, evidence: [] },
        })}
      />
    );
    expect(screen.queryByText(/Training load ratio not available yet/)).toBeNull();
  });

  it('quotes the why text from the readiness state', () => {
    const state = base();
    render(<TodayBody state={state} />);
    expect(screen.getByText('Why:').closest('p')).toHaveTextContent(whyText(state.readiness));
  });
});

describe('TodayBody readiness inputs', () => {
  function inputRow(label: string): HTMLElement {
    const row = screen.getByText(label, { selector: 'span' }).closest('li');
    if (!row) throw new Error(`no row for ${label}`);
    return row;
  }

  it('shows each input value, its baseline when it has one, and its weight as a whole percent', () => {
    render(<TodayBody state={base()} />);
    expect(inputRow('HRV')).toHaveTextContent(
      `${formatMs(48)} · 7-day baseline ${formatMs(51)} · 40%`
    );
    expect(inputRow('Resting HR')).toHaveTextContent(
      `${formatBpm(54)} · 7-day baseline ${formatBpm(52)} · 30%`
    );
    expect(inputRow('Sleep')).toHaveTextContent(`${formatHoursMinutes(7.2 * 3600)} · 30%`);
    expect(inputRow('Sleep').textContent).not.toMatch(/baseline/);
  });

  it('shows a training-load input to two decimals', () => {
    render(
      <TodayBody
        state={base({
          readiness: {
            score: 60,
            label: 'ready',
            reason: null,
            components: [
              {
                name: 'load',
                value: 1.234,
                baseline: null,
                subScore: 70,
                weight: 0.1,
                evidence: [],
              },
            ],
          },
        })}
      />
    );
    expect(inputRow('Training load')).toHaveTextContent('1.23 · 10%');
  });

  it('marks an input with no component as not weighted', () => {
    render(
      <TodayBody
        state={base({
          readiness: { score: null, label: null, reason: 'Not enough data', components: [] },
        })}
      />
    );
    expect(inputRow('Training load')).toHaveTextContent('no data yet · not weighted');
    expect(screen.getAllByText('no data yet · not weighted')).toHaveLength(4);
  });
});

describe('TodayBody overnight tiles', () => {
  function tile(label: string): HTMLElement {
    const el = screen.getByText(label, { selector: 'p' });
    const card = el.parentElement;
    if (!card) throw new Error(`no tile for ${label}`);
    return card;
  }

  it('shows the HRV tile value in whole ms, its unit, and its tone from the delta', () => {
    render(<TodayBody state={base()} />);
    expect(tile('HRV')).toHaveTextContent('48');
    expect(tile('HRV').querySelector('small')).toHaveTextContent('ms');
    const detail = screen.getByText('▼ 3 ms vs baseline');
    expect(detail).toHaveClass(TONE_TEXT[deltaTone(-3, true)]);
  });

  it('gives the HRV tile a dash and a "no HRV" line when there is no value', () => {
    render(
      <TodayBody state={base({ tiles: { ...base().tiles, hrv: { value: null, delta: null } } })} />
    );
    expect(tile('HRV')).toHaveTextContent('—');
    expect(screen.getByText('No HRV for today yet')).toBeInTheDocument();
  });

  it('shows the sleep duration with a score and a deep-sleep time, and a dash for an unknown score', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(tile('Sleep')).toHaveTextContent(formatHoursMinutes(25920));
    expect(tile('Sleep').querySelector('small')).toBeNull();
    expect(screen.getByText('score 81 · deep 1h24')).toBeInTheDocument();
    unmount();

    render(
      <TodayBody
        state={base({
          tiles: { ...base().tiles, sleep: { seconds: 25920, score: null, deepSeconds: 5040 } },
        })}
      />
    );
    expect(screen.getByText('score — · deep 1h24')).toBeInTheDocument();
  });

  it('shows the resting HR tile in whole bpm, with its unit and the delta tone', () => {
    render(<TodayBody state={base()} />);
    expect(tile('Resting HR')).toHaveTextContent('54');
    expect(tile('Resting HR').querySelector('small')).toHaveTextContent('bpm');
    expect(screen.getByText('▲ 2 bpm vs baseline')).toHaveClass(TONE_TEXT[deltaTone(2, false)]);
  });

  it('shows the VO2max tile to one decimal, with the 30-day change, or the date of the last reading', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(tile('VO₂max')).toHaveTextContent('52.1');
    expect(tile('VO₂max').querySelector('small')).toHaveTextContent('ml/kg/min');
    expect(screen.getByText('▲ 1 in 30 d')).toBeInTheDocument();
    unmount();

    render(
      <TodayBody
        state={base({
          tiles: {
            ...base().tiles,
            vo2max: { value: 52.1, sport: 'generic', date: '2030-03-05', delta30d: null },
          },
        })}
      />
    );
    expect(screen.getByText('last reading 2030-03-05')).toBeInTheDocument();
  });

  it('shows the VO2max tile with a dash and a "no reading" line when there is no value', () => {
    render(
      <TodayBody
        state={base({
          tiles: {
            ...base().tiles,
            vo2max: { value: null, sport: null, date: null, delta30d: null },
          },
        })}
      />
    );
    expect(tile('VO₂max')).toHaveTextContent('—');
    expect(screen.getByText('No VO₂max reading yet')).toBeInTheDocument();
  });

  it('shows no HRV or resting HR tile unit when the value is missing', () => {
    render(
      <TodayBody
        state={base({
          tiles: {
            ...base().tiles,
            hrv: { value: null, delta: null },
            rhr: { value: null, delta: null },
          },
        })}
      />
    );
    expect(screen.getByText('No resting HR for today yet')).toBeInTheDocument();
    expect(tile('Resting HR').querySelector('small')).toHaveTextContent('bpm');
  });
});

describe('TodayBody signals', () => {
  it('names the empty signal list plainly', () => {
    render(<TodayBody state={base({ signals: [] })} />);
    expect(
      screen.getByText('No signals. Nothing in the recent data crosses a watch threshold.')
    ).toBeInTheDocument();
  });

  it('lists each signal with its title, severity tag, note and evidence', () => {
    render(
      <TodayBody
        state={base({
          signals: [
            {
              kind: 'hrv_down',
              severity: 'alert',
              value: 40,
              baseline: 50,
              evidence: [
                {
                  metric: 'hrv_last_night',
                  from: '2030-03-01',
                  to: '2030-03-10',
                  value: 40.26,
                  unit: 'ms',
                  n: 4,
                },
                {
                  metric: 'rhr',
                  from: '2030-03-01',
                  to: '2030-03-10',
                  value: 54,
                  unit: 'bpm',
                  n: 4,
                },
              ],
              note: 'HRV fell below your usual range.',
            },
            {
              kind: 'sleep_short',
              severity: 'info',
              value: 5,
              baseline: null,
              evidence: [],
              note: 'Short night.',
            },
          ],
        })}
      />
    );
    expect(screen.getByText('HRV below your baseline')).toBeInTheDocument();
    expect(screen.getByText('ALERT')).toBeInTheDocument();
    expect(screen.getByText('HRV fell below your usual range.')).toBeInTheDocument();
    expect(screen.getByText('hrv last night 40.3 ms · rhr 54 bpm')).toBeInTheDocument();
    expect(screen.getByText('Short sleep')).toBeInTheDocument();
    expect(screen.getByText('INFO')).toBeInTheDocument();
    expect(screen.queryByText(/No signals\./)).toBeNull();
  });

  it('uses the watch tag for a watch-level signal', () => {
    render(
      <TodayBody
        state={base({
          signals: [
            {
              kind: 'load_spike',
              severity: 'watch',
              value: 1.6,
              baseline: null,
              evidence: [],
              note: 'Load up.',
            },
          ],
        })}
      />
    );
    expect(screen.getByText('Training load spike')).toBeInTheDocument();
    expect(screen.getByText('WATCH')).toBeInTheDocument();
  });

  it('always carries the not-medical-advice note', () => {
    render(<TodayBody state={base()} />);
    expect(screen.getByText(INFORMATIONAL_NOTE, { exact: false })).toBeInTheDocument();
  });
});

describe('TodayBody resting HR card', () => {
  it('names the shaded band only when the chart has one', () => {
    const { unmount } = render(<TodayBody state={base()} />);
    expect(
      screen.getByText(/Resting HR, last 30 days · shaded: your 7-day range/)
    ).toBeInTheDocument();
    unmount();

    render(
      <TodayBody state={base({ rhr: { values: RHR_VALUES, band: null, min: 46, max: 60 } })} />
    );
    expect(screen.getByText('Resting HR, last 30 days', { exact: true })).toBeInTheDocument();
  });

  it('says there is no resting HR, and draws no chart, when every day is empty', () => {
    render(
      <TodayBody state={base({ rhr: { values: [null, null], band: null, min: 0, max: 1 } })} />
    );
    expect(screen.getByText('No resting HR in the last 30 days.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Resting HR, last 30 days' })).toBeNull();
  });

  it('draws the chart when there is at least one reading', () => {
    render(<TodayBody state={base()} />);
    expect(screen.queryByText('No resting HR in the last 30 days.')).toBeNull();
    expect(screen.getByRole('img', { name: 'Resting HR, last 30 days' })).toBeInTheDocument();
  });
});

describe('TodayBody detail branches', () => {
  it('titles the combined resting HR and HRV signal', () => {
    render(
      <TodayBody
        state={base({
          signals: [
            {
              kind: 'rhr_up_hrv_down',
              severity: 'watch',
              value: 54,
              baseline: 52,
              evidence: [],
              note: 'Both moved the wrong way.',
            },
          ],
        })}
      />
    );
    expect(screen.getByText('Resting HR up while HRV is down')).toBeInTheDocument();
    expect(screen.getByText('Both moved the wrong way.')).toBeInTheDocument();
  });

  it('shows an HRV input with no baseline as its value alone', () => {
    render(
      <TodayBody
        state={base({
          readiness: {
            score: 72,
            label: 'good to train',
            reason: null,
            components: [
              { name: 'hrv', value: 48, baseline: null, subScore: 80, weight: 0.4, evidence: [] },
            ],
          },
        })}
      />
    );
    const row = screen.getByText('HRV', { selector: 'span' }).closest('li');
    expect(row).toHaveTextContent(`${formatMs(48)} · 40%`);
    expect(row?.textContent).not.toMatch(/baseline/);
  });

  it('shows a sleep input with a baseline without naming it, since sleep has no baseline line', () => {
    render(
      <TodayBody
        state={base({
          readiness: {
            score: 72,
            label: 'good to train',
            reason: null,
            components: [
              { name: 'sleep', value: 7.2, baseline: 7.5, subScore: 90, weight: 0.3, evidence: [] },
            ],
          },
        })}
      />
    );
    const row = screen.getByText('Sleep', { selector: 'span' }).closest('li');
    expect(row).toHaveTextContent(`${formatHoursMinutes(7.2 * 3600)} · 30%`);
    expect(row?.textContent).not.toMatch(/baseline/);
  });

  it('shows the readiness label after a spaced middle dot', () => {
    render(<TodayBody state={base()} />);
    expect(screen.getByText(/^Readiness ·/)).toHaveTextContent('Readiness · good to train');
  });

  it('shows a dash for a resting HR tile with no value', () => {
    render(
      <TodayBody state={base({ tiles: { ...base().tiles, rhr: { value: null, delta: null } } })} />
    );
    const card = screen.getByText('Resting HR', { selector: 'p' }).parentElement;
    expect(card).toHaveTextContent('—');
  });

  it('tones a rising VO2max as good, not bad', () => {
    render(<TodayBody state={base()} />);
    expect(screen.getByText('▲ 1 in 30 d')).toHaveClass(TONE_TEXT[deltaTone(1, true)]);
  });
});
