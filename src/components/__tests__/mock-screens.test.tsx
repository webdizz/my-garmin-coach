/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { BarChart, LineChart, LoadChart } from '../mock-charts';
import { Card, SampleNote, ScreenHeader, Section, Tag, TONE_TEXT } from '../mock-ui';

describe('mock chart components', () => {
  it('renders a labelled line chart with a band', () => {
    render(<LineChart data={[1, 2, 3]} min={0} max={4} band={[1, 3]} label="HRV" />);
    expect(screen.getByRole('img', { name: 'HRV' })).toBeInTheDocument();
  });

  it('renders the bar chart with highlighted and empty bars', () => {
    render(
      <BarChart values={[0, 95, 40]} labels={['Mon', 'Tue', 'Wed']} highlight={[2]} label="Week" />
    );
    expect(screen.getByRole('img', { name: 'Week' })).toBeInTheDocument();
    expect(screen.getByText('Tue')).toBeInTheDocument();
  });

  it('renders the training load chart', () => {
    render(<LoadChart acute={[10, 60]} chronic={[20, 40, 50]} label="Load" />);
    expect(screen.getByRole('img', { name: 'Load' })).toBeInTheDocument();
  });
});

describe('mock ui chrome', () => {
  it('renders sections, cards, tags, headers and notes', () => {
    render(
      <>
        <ScreenHeader kicker="kick" title="Head" tag={<Tag tone="warn">TAG</Tag>} />
        <Section title="Sec">
          <Card className="extra">body</Card>
        </Section>
        <SampleNote />
      </>
    );
    expect(screen.getByRole('heading', { name: 'Head' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sec' })).toBeInTheDocument();
    expect(screen.getByText('TAG')).toBeInTheDocument();
    expect(screen.getByText(/Sample data/)).toBeInTheDocument();
    expect(TONE_TEXT.bad).toContain('bad');
  });
});
