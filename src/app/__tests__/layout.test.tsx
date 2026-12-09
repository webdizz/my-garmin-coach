/** @jest-environment node */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { TabNav } from '@/components/tab-nav';
import { Geist, Geist_Mono } from 'next/font/google';
import RootLayout, { metadata } from '../layout';

jest.mock('next/font/google', () => ({
  Geist: jest.fn(() => ({ variable: '--font-geist-sans' })),
  Geist_Mono: jest.fn(() => ({ variable: '--font-geist-mono' })),
}));
jest.mock('@/components/tab-nav', () => ({ TabNav: () => null }));

type El = ReactElement<{ className?: string; children?: ReactNode; lang?: string }>;

describe('root layout', () => {
  it('loads Geist and Geist Mono for Latin text, each as a CSS variable', () => {
    expect(Geist).toHaveBeenCalledWith({ variable: '--font-geist-sans', subsets: ['latin'] });
    expect(Geist_Mono).toHaveBeenCalledWith({ variable: '--font-geist-mono', subsets: ['latin'] });
  });

  it('names the app and describes it for search and share previews', () => {
    expect(metadata.title).toBe('Baseline');
    expect(metadata.description).toBe('Personal Garmin training and health coach');
  });

  it('renders an English document with both font variables, antialiased and full height', () => {
    const html = RootLayout({ children: null, params: Promise.resolve({}) }) as El;
    expect(html.type).toBe('html');
    expect(html.props.lang).toBe('en');
    expect(html.props.className).toBe('--font-geist-sans --font-geist-mono h-full antialiased');
  });

  it('lays the body out as a column that fills the viewport', () => {
    const html = RootLayout({ children: null, params: Promise.resolve({}) }) as El;
    const body = html.props.children as ReactElement<{ className: string }>;
    expect(body.type).toBe('body');
    expect(body.props.className).toBe('min-h-full flex flex-col');
  });

  it('renders the page, then a spacer that clears the fixed tab bar, then the tab bar', () => {
    const page = <p>page content</p>;
    const html = RootLayout({ children: page, params: Promise.resolve({}) }) as El;
    const body = html.props.children as ReactElement<{ children: ReactNode[] }>;
    const [child, spacer, tabs] = body.props.children as ReactElement<{
      className?: string;
      'aria-hidden'?: string;
    }>[];
    expect(child).toBe(page);
    expect(spacer.props['aria-hidden']).toBe('true');
    expect(spacer.props.className).toBe('h-[calc(7rem+env(safe-area-inset-bottom))] shrink-0');
    expect(isValidElement(tabs)).toBe(true);
    expect(tabs.type).toBe(TabNav);
  });
});
