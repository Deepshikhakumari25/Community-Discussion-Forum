'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const resetToken = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    setToken(resetToken);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const values = new FormData(event.currentTarget);
    const password = String(values.get('password') ?? '');
    if (password !== values.get('confirmPassword')) {
      setError('Passwords do not match.');
      setPending(false);
      return;
    }
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      router.replace('/login?passwordReset=1');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reset your password.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell grid min-h-[calc(100vh-72px)] place-items-center py-12">
      <section className="panel w-full max-w-[460px] p-7 sm:p-9">
        <h1 className="text-3xl font-black tracking-tight">Choose a new password</h1>
        {!token ? (
          <p role="alert" className="mt-5 text-sm text-red-700">This reset link is invalid or missing. Request a new one.</p>
        ) : (
          <form className="mt-7 space-y-4" onSubmit={submit}>
            <label className="block text-sm font-bold">
              New password
              <input className="field mt-2" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
            </label>
            <label className="block text-sm font-bold">
              Confirm password
              <input className="field mt-2" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button disabled={pending} className="button-primary w-full">{pending ? 'Updating…' : 'Update password'}</button>
          </form>
        )}
        <p className="mt-6 text-center text-sm text-muted"><Link href="/forgot-password" className="font-bold text-forest">Request another reset link</Link></p>
      </section>
    </main>
  );
}
