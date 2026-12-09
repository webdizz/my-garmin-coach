/** @jest-environment node */
import { Suspense, type ReactElement } from 'react';
import Home, { metadata } from '../page';

jest.mock('server-only', () => ({}));

describe('Today page shell', () => {
  it('is titled for Today', () => {
    expect(metadata.title).toBe('Today · Baseline');
  });

  it('wraps the request-time Today content in Suspense with a plain main fallback', () => {
    const shell = Home() as ReactElement<{ fallback: ReactElement<{ className: string }> }>;
    expect(shell.type).toBe(Suspense);
    expect(shell.props.fallback.type).toBe('main');
    expect(shell.props.fallback.props.className).toBe('min-h-screen bg-[var(--color-bg)]');
  });
});
