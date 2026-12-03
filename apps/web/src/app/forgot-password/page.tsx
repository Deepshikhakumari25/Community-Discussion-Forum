'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = event.currentTarget;
    try {
      await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: new FormData(form).get('email') }),
      });
      setSubmitted(true);
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to submit your request.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell grid min-h-[calc(100vh-72px)] place-items-center py-12">
      <section className="panel w-full max-w-[460px] p-7 sm:p-9">
        <h1 className="text-3xl font-black tracking-tight">Reset your password</h1>
        <p className="mt-2 text-muted">Enter your account email and we’ll send recovery instructions if an active account matches.</p>
        {submitted ? (
          <p role="status" className="mt-6 rounded-xl bg-[#eaf5e9] p-4 text-sm text-forest">
            If an active account matches that email, password recovery instructions will be sent.
          </p>
        ) : (
          <form className="mt-7 space-y-4" onSubmit={submit}>
            <label className="block text-sm font-bold">
              Email
              <input className="field mt-2" name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button disabled={pending} className="button-primary w-full">{pending ? 'Submitting…' : 'Send instructions'}</button>
          </form>
        )}
        <p className="mt-6 text-center text-sm text-muted"><Link href="/login" className="font-bold text-forest">Back to login</Link></p>
      </section>
    </main>
  );
}
