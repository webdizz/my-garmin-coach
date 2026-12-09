/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { KeyBanner } from '../key-banner';

describe('KeyBanner expiry wording', () => {
  it('says "1 day" in the singular, exactly', () => {
    render(<KeyBanner expiry={{ state: 'expiring', expiresOn: '2030-03-11', daysLeft: 1 }} />);
    expect(screen.getByText('Garmin key expires in 1 day')).toBeInTheDocument();
  });

  it('says "days" in the plural for more than one day, exactly', () => {
    render(<KeyBanner expiry={{ state: 'expiring', expiresOn: '2030-03-13', daysLeft: 3 }} />);
    expect(screen.getByText('Garmin key expires in 3 days')).toBeInTheDocument();
  });
});
