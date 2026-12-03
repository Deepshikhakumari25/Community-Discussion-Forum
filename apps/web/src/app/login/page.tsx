'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, AuthResponse, setSession } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const values = new FormData(event.currentTarget);
    try {
      const session = await api<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: values.get('email'), password: values.get('password') }),
      });
      setSession(session);
      router.push('/feed');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in.');
    } finally { setPending(false); }
  }

  return (
    <main className="shell grid min-h-[calc(100vh-72px)] place-items-center py-12">
      <section className="panel w-full max-w-[460px] p-7 sm:p-9">
        <span className="text-sm font-bold uppercase tracking-[.15em] text-forest">Welcome back</span>
        <h1 className="mt-3 text-3xl font-black tracking-tight">Good to have you here.</h1>
        <p className="mt-2 text-muted">Log in to pick up where you left off.</p>
        <form className="mt-7 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-bold">Email<input className="field mt-2" name="email" type="email" autoComplete="email" required /></label>
          <label className="block text-sm font-bold">Password<input className="field mt-2" name="password" type="password" autoComplete="current-password" required minLength={8} /></label>
          <p className="text-right text-sm"><Link href="/forgot-password" className="font-semibold text-forest">Forgot password?</Link></p>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={pending} className="button-primary w-full">{pending ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">New to Gather? <Link href="/register" className="font-bold text-forest">Create an account</Link></p>
      </section>
    </main>
  );
}
