'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, AuthResponse, setSession } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const values = new FormData(event.currentTarget);
    try {
      const session = await api<AuthResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: values.get('email'),
          username: values.get('username'),
          displayName: values.get('displayName'),
          password: values.get('password'),
        }),
      });
      setSession(session);
      router.push('/feed');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create account.');
    } finally { setPending(false); }
  }

  return (
    <main className="shell grid min-h-[calc(100vh-72px)] place-items-center py-12">
      <section className="panel w-full max-w-[480px] p-7 sm:p-9">
        <span className="text-sm font-bold uppercase tracking-[.15em] text-forest">Your next conversation</span>
        <h1 className="mt-3 text-3xl font-black tracking-tight">Join the community.</h1>
        <p className="mt-2 text-muted">Make an account and find your people.</p>
        <form className="mt-7 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-bold">Display name<input className="field mt-2" name="displayName" required maxLength={60} autoComplete="name" /></label>
          <label className="block text-sm font-bold">Username<input className="field mt-2" name="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" /></label>
          <label className="block text-sm font-bold">Email<input className="field mt-2" name="email" type="email" required autoComplete="email" /></label>
          <label className="block text-sm font-bold">Password<input className="field mt-2" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" /></label>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={pending} className="button-primary w-full">{pending ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">Already a member? <Link href="/login" className="font-bold text-forest">Log in</Link></p>
      </section>
    </main>
  );
}
