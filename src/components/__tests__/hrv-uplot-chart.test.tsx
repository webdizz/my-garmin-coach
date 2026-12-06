import { StrictMode } from 'react';
import { render } from '@testing-library/react';
import uPlot from 'uplot';
import { HrvUplotChart } from '../hrv-uplot-chart';

jest.mock('uplot', () => {
  const ctor = jest.fn();
  return { __esModule: true, default: ctor };
});

type Inst = { setData: jest.Mock; setSize: jest.Mock; destroy: jest.Mock };
const ctor = uPlot as unknown as jest.Mock;
let instances: Inst[] = [];
let roCallback: (() => void) | null = null;

beforeEach(() => {
  instances = [];
  roCallback = null;
  ctor.mockReset();
  ctor.mockImplementation(function () {
    const inst: Inst = { setData: jest.fn(), setSize: jest.fn(), destroy: jest.fn() };
    instances.push(inst);
    return inst;
  });
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    constructor(cb: () => void) {
      roCallback = cb;
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  };
});

const days = [
  { date: '2026-01-01', value: 50 },
  { date: '2026-01-02', value: null },
  { date: '2026-01-03', value: 60 },
];
const band = { low: 45, high: 65, n: 20 };

describe('HrvUplotChart', () => {
  it('formats x-axis dates without the year', () => {
    render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    const xAxis = (opts.axes as uPlot.Axis[])[0];
    const values = xAxis.values as (u: uPlot, splits: number[]) => string[];
    const labels = values(undefined as unknown as uPlot, [Date.UTC(2026, 11, 6) / 1000]);
    expect(labels[0]).not.toMatch(/2026/);
    expect(labels[0]).toMatch(/Dec/);
  });

  it('styles axis labels and grid with the design-token colours, not uPlot black', () => {
    render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    const [xAxis, yAxis] = opts.axes as uPlot.Axis[];
    expect(xAxis.stroke).toBe('#e8eef3');
    expect(yAxis.stroke).toBe('#e8eef3');
    expect(yAxis.grid?.stroke).toBe('#232d37');
    expect(xAxis.stroke).not.toBe('#000');
  });

  it('creates one uPlot with spanGaps false and points shown', () => {
    const { getByRole } = render(
      <HrvUplotChart days={days} band={band} ariaLabel="HRV, last 3 days" />
    );
    expect(getByRole('img').getAttribute('aria-label')).toBe('HRV, last 3 days');
    expect(ctor).toHaveBeenCalledTimes(1);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    expect(opts.series[1]?.spanGaps).toBe(false);
    expect(opts.series[1]?.points?.show).toBe(true);
  });

  it('series data has null at each missing index and the values elsewhere', () => {
    render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    const data = ctor.mock.calls[0][1] as number[][];
    expect(data[1]).toEqual([50, null, 60]);
    expect(data[0]).toHaveLength(3);
    expect(data[0][0]).toBe(new Date(2026, 0, 1).getTime() / 1000);
    expect(data[0][1]).toBe(new Date(2026, 0, 2).getTime() / 1000);
  });

  it('band: adds two edge series, shades between them, and feeds the band values as data', () => {
    render(<HrvUplotChart days={days} band={band} ariaLabel="x" />);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    const data = ctor.mock.calls[0][1] as number[][];
    expect(opts.series).toHaveLength(4);
    expect(opts.bands).toEqual([{ series: [3, 2], fill: 'rgba(76,195,161,0.15)' }]);
    expect(data).toHaveLength(4);
    expect(data[2]).toEqual([45, 45, 45]);
    expect(data[3]).toEqual([65, 65, 65]);
  });

  it('no band: two series and no bands option', () => {
    render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    expect(opts.series).toHaveLength(2);
    expect(opts.bands).toBeUndefined();
  });

  it('resize: ResizeObserver callback calls setSize with container width', () => {
    const { getByRole } = render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    const el = getByRole('img');
    Object.defineProperty(el, 'clientWidth', { value: 321, configurable: true });
    roCallback?.();
    expect(instances[0].setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 321 }));
  });

  it('destroy: unmount calls the instance destroy()', () => {
    const { unmount } = render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    unmount();
    expect(instances[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('range change: rerender with a different days array calls setData, not a second create', () => {
    const { rerender } = render(<HrvUplotChart days={days} band={null} ariaLabel="x" />);
    rerender(<HrvUplotChart days={days.slice(0, 2)} band={null} ariaLabel="y" />);
    expect(ctor).toHaveBeenCalledTimes(1);
    expect(instances[0].setData).toHaveBeenCalled();
    expect(instances[0].setData.mock.calls.at(-1)?.[0][1]).toEqual([50, null]);
  });

  it('StrictMode: mount, unmount, mount leaves exactly one live instance', () => {
    const { unmount } = render(
      <StrictMode>
        <HrvUplotChart days={days} band={null} ariaLabel="x" />
      </StrictMode>
    );
    const live = () => instances.filter((i) => i.destroy.mock.calls.length === 0).length;
    expect(live()).toBe(1);
    unmount();
    expect(live()).toBe(0);
  });

  it('options contain no interaction plugins beyond defaults and no tap/zoom handlers', () => {
    render(<HrvUplotChart days={days} band={band} ariaLabel="x" />);
    const opts = ctor.mock.calls[0][0] as uPlot.Options;
    expect(opts.plugins).toBeUndefined();
    expect(opts.hooks).toBeUndefined();
    expect(opts.cursor).toEqual(expect.objectContaining({ show: false }));
    expect(opts.select).toEqual(expect.objectContaining({ show: false }));
  });
});
