import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getSession } from '@/auth';
import { BaselineMark } from '../baseline-mark';
import { LoginForm } from './login-form';

export const metadata = { title: 'Unlock · Baseline' };

async function RedirectIfSignedIn() {
  if (await getSession(await headers())) redirect('/');
  return null;
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col justify-center bg-[var(--color-bg)] px-7 text-[var(--color-text)]">
      <div className="flex items-center gap-3">
        <BaselineMark size={40} />
        <h1 className="text-[28px] font-semibold">Baseline</h1>
      </div>
      <p className="mt-1 text-sm text-[var(--color-muted)]">Know your baseline. Let&apos;s go.</p>
      <LoginForm />
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
    </main>
  );
}
