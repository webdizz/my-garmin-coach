import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { TabNav } from '@/components/tab-nav';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Baseline',
  description: 'Personal Garmin training and health coach',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        {/* Spacer so the last card scrolls clear of the fixed TabNav. */}
        <div aria-hidden="true" className="h-[calc(7rem+env(safe-area-inset-bottom))] shrink-0" />
        <TabNav />
      </body>
    </html>
  );
}
