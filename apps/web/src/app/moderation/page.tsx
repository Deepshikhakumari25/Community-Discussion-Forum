'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface Flag {
  id: string;
  reason: string;
  details: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  reporter: { username: string };
  post: { id: string; title: string } | null;
  comment: { id: string; body: string; postId: string } | null;
}

export default function ModerationPage() {
  const [flags, setFlags] = useState<Flag[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<Flag[]>('/moderation/flags')
      .then(setFlags)
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  async function resolve(id: string, status: 'APPROVED' | 'REJECTED') {
    try {
      await api(`/moderation/flags/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setFlags((current) => current.map((flag) => flag.id === id ? { ...flag, status } : flag));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to resolve report'); }
  }

  return (
    <main className="shell max-w-5xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Community care</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Moderation queue</h1>
      <p className="mt-2 text-muted">Review member reports and record a decision.</p>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {loading ? <div className="panel mt-6 p-8 text-sm text-muted">Loading reports…</div> : error ? null : flags.length === 0 ? <div className="panel mt-6 p-8 text-sm text-muted">No reports are waiting for review.</div> : <div className="mt-6 space-y-4">{flags.map((flag) => <article key={flag.id} className="panel p-5">
        <div className="flex flex-wrap justify-between gap-3"><p className="font-bold">{flag.reason.replaceAll('_', ' ')} <span className="ml-2 rounded-full bg-canvas px-3 py-1 text-xs text-muted">{flag.status}</span></p><p className="text-xs text-muted">Reported by @{flag.reporter.username} · {new Date(flag.createdAt).toLocaleString()}</p></div>
        <p className="mt-3 text-sm text-muted">{flag.post?.title ?? flag.comment?.body ?? 'Content unavailable'}</p>
        {flag.details && <p className="mt-2 text-sm">{flag.details}</p>}
        {flag.status === 'PENDING' && <div className="mt-4 flex gap-2"><button onClick={() => void resolve(flag.id, 'APPROVED')} className="button-primary">Approve</button><button onClick={() => void resolve(flag.id, 'REJECTED')} className="rounded-full border border-[#dfe6df] px-4 py-2 text-sm font-bold">Reject</button></div>}
      </article>)}</div>}
    </main>
  );
}
