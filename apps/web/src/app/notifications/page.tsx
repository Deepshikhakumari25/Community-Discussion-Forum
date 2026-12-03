'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface Notice {
  id: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  actor: { username: string; displayName: string } | null;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<Notice[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ items: Notice[]; unreadCount: number }>('/notifications')
      .then((result) => { setItems(result.items); setUnreadCount(result.unreadCount); })
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  async function markRead(id: string) {
    try {
      await api(`/notifications/${id}/read`, { method: 'POST' });
      setItems((current) => current.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString() } : item));
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to mark notification read'); }
  }

  async function markAllRead() {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
      setUnreadCount(0);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update notifications'); }
  }

  return (
    <main className="shell max-w-4xl py-10">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Your activity</p><h1 className="mt-2 text-4xl font-black tracking-tight">Notifications</h1><p className="mt-2 text-sm text-muted">{unreadCount} unread</p></div><button onClick={() => void markAllRead()} disabled={unreadCount === 0} className="rounded-full border border-[#dfe6df] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Mark all as read</button></div>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {loading ? <div className="panel mt-6 p-8 text-muted">Loading notifications…</div> : items.length === 0 ? <div className="panel mt-6 p-8 text-center text-sm text-muted">You’re all caught up. New replies and messages will show here.</div> :
        <div className="mt-6 space-y-3">{items.map((item) => <article key={item.id} className={`panel flex items-start justify-between gap-4 p-5 ${item.readAt ? '' : 'border-l-4 border-l-forest'}`}>
          <div><p className="font-bold">{item.title}</p><p className="mt-1 text-sm leading-6 text-muted">{item.body}</p><p className="mt-2 text-xs text-muted">{new Date(item.createdAt).toLocaleString()}</p>
            <div className="mt-3 flex gap-4 text-sm font-bold text-forest">{item.link && <Link href={item.link} onClick={() => { if (!item.readAt) void markRead(item.id); }}>Open →</Link>}{!item.readAt && <button onClick={() => void markRead(item.id)}>Mark read</button>}</div>
          </div><span className="text-lg" aria-hidden="true">{item.readAt ? '○' : '●'}</span>
        </article>)}</div>}
    </main>
  );
}
