/** @jest-environment node */
import { Suspense, type ReactElement } from 'react';
import YouPage, { metadata } from '../page';

jest.mock('server-only', () => ({}));

describe('You page shell', () => {
  it('titles the page', () => {
    expect(metadata.title).toBe('You · Baseline');
  });

  it('wraps the request-time body in Suspense with a plain main as the fallback', () => {
    const shell = YouPage() as ReactElement<{ fallback: ReactElement<{ className: string }> }>;
    expect(shell.type).toBe(Suspense);
    expect(shell.props.fallback.type).toBe('main');
    expect(shell.props.fallback.props.className).toBe('min-h-screen bg-[var(--color-bg)]');
  });
});
