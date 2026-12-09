/** @jest-environment jsdom */
import { cloneElement, type ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrendChart } from '../trend-chart';

jest.mock('recharts', () => {
  const actual = jest.requireActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number }> }) =>
      cloneElement(children, { width: 300, height: 200 } as { width: number }),
  };
});

const series = [
  {
    name: 'HRV',
    color: '#4cc3a1',
    points: [
      { date: '2026-01-01', value: 50 },
      { date: '2026-01-02', value: null },
      { date: '2026-01-03', value: 60 },
    ],
  },
];
const format = { unit: 'ms', decimals: 0 } as const;

function setup(extra: Partial<Parameters<typeof TrendChart>[0]> = {}) {
  render(<TrendChart ariaLabel="HRV chart" series={series} format={format} {...extra} />);
  const box = screen.getByRole('img', { name: 'HRV chart' });
  box.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 300, height: 200, right: 300, bottom: 200 }) as DOMRect;
  return box;
}

const touch = (x: number) => ({ touches: [{ clientX: x, clientY: 10 }] });
const SHADE = 'rgba(76,195,161,0.15)';

describe('TrendChart', () => {
  it('shows the formatted value of the touched point', () => {
    const box = setup();
    fireEvent.touchStart(box, touch(0));
    fireEvent.touchMove(box, touch(300));
    expect(screen.getByTestId('trend-readout')).toHaveTextContent('60 ms');
    expect(screen.getByTestId('trend-readout')).toHaveTextContent('2026-01-03');
  });

  it('shows no value and does not throw on a null point', () => {
    const box = setup();
    fireEvent.touchStart(box, touch(150));
    expect(screen.getByTestId('trend-readout')).not.toHaveTextContent('ms');
    expect(screen.getByTestId('trend-readout')).toHaveTextContent('2026-01-02');
  });

  it('keeps vertical scroll with the page', () => {
    const box = setup();
    expect(box.style.touchAction).toBe('pan-y');
  });

  it('clears the readout when the touch ends', () => {
    const box = setup();
    fireEvent.touchStart(box, touch(300));
    expect(screen.getByTestId('trend-readout')).toHaveTextContent('2026-01-03');
    fireEvent.touchEnd(box);
    expect(screen.getByTestId('trend-readout')).toBeEmptyDOMElement();
  });

  it('draws no shaded fill without a band or a reference zone', () => {
    setup();
    expect(document.querySelectorAll(`[fill="${SHADE}"]`)).toHaveLength(0);
  });

  it('draws the band and the reference zone as shaded fills', () => {
    setup({
      band: [
        { date: '2026-01-01', low: 40, high: 70 },
        { date: '2026-01-03', low: 42, high: 68 },
      ],
      referenceZone: [45, 65],
    });
    expect(document.querySelectorAll(`[fill="${SHADE}"]`)).toHaveLength(2);
  });

  it('names each series in a legend when there is more than one', () => {
    render(
      <TrendChart
        ariaLabel="Two sports"
        series={[
          { name: 'running', color: '#c4f24a', points: [{ date: '2026-01-01', value: 52 }] },
          { name: 'cycling', color: '#7cb8ff', points: [{ date: '2026-01-01', value: 48 }] },
        ]}
        format={format}
      />
    );
    const legend = document.querySelector('.recharts-legend-wrapper');
    expect(legend).toHaveTextContent('running');
    expect(legend).toHaveTextContent('cycling');
  });

  it('draws no legend for a single series, since the card title already names it', () => {
    setup();
    expect(document.querySelector('.recharts-legend-wrapper')).toBeNull();
  });

  const axisTexts = () =>
    Array.from(document.querySelectorAll('.recharts-wrapper text')).map((t) => t.textContent);

  it('labels the x axis with month and day, not the raw ISO date', () => {
    setup();
    const texts = axisTexts();
    expect(texts.filter((t) => /^[A-Z][a-z]{2} \d{1,2}$/.test(t)).length).toBeGreaterThan(0);
    expect(texts.some((t) => /\d{4}-\d{2}-\d{2}/.test(t))).toBe(false);
  });

  it('labels the y axis with the unit', () => {
    setup();
    expect(axisTexts().filter((t) => /^\d+ ms$/.test(t)).length).toBeGreaterThan(0);
  });
});
