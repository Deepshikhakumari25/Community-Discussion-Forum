'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: 'ADMIN' | 'MOD' | 'MEMBER';
  isActive: boolean;
}

export default function AdminPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<{ items: AdminUser[] }>('/admin/users')
      .then(({ items }) => setUsers(items))
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  async function changeRole(id: string, role: AdminUser['role']) {
    setError('');
    setNotice('');
    try {
      const updated = await api<AdminUser>(`/admin/users/${id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setUsers((current) => current.map((user) => user.id === id ? { ...user, role: updated.role } : user));
      setNotice(`@${updated.username} is now ${updated.role}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update role.');
    }
  }

  async function publishAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError('');
    setNotice('');
    try {
      const result = await api<{ recipientCount: number }>('/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: values.get('title'),
          body: values.get('body'),
          link: values.get('link') || undefined,
        }),
      });
      form.reset();
      setNotice(`Announcement delivered to ${result.recipientCount} active member(s).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to publish announcement.');
    }
  }

  return (
    <main className="shell max-w-5xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Administration</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Community controls</h1>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-xl bg-[#eaf5e9] p-4 text-sm text-forest">{notice}</p>}

      <section className="panel mt-6 p-6">
        <h2 className="text-xl font-bold">System announcement</h2>
        <p className="mt-1 text-sm text-muted">Send an in-app notification to all active members.</p>
        <form onSubmit={publishAnnouncement} className="mt-4 space-y-3">
          <label className="block text-sm font-bold">Title<input name="title" className="field mt-2" required maxLength={120} /></label>
          <label className="block text-sm font-bold">Message<textarea name="body" className="field mt-2 min-h-24" required maxLength={5000} /></label>
          <label className="block text-sm font-bold">Internal link <span className="font-normal text-muted">(optional; must begin with one /)</span><input name="link" className="field mt-2" maxLength={500} pattern="/(?!/).*" /></label>
          <div className="flex justify-end"><button className="button-primary">Publish announcement</button></div>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold">Members and roles</h2>
        {loading ? <div className="panel mt-4 p-6 text-muted">Loading members…</div> : (
          <div className="mt-4 space-y-3">
            {users.map((user) => (
              <article key={user.id} className="panel flex flex-wrap items-center justify-between gap-3 p-4">
                <div><p className="font-bold">{user.displayName} <span className="font-normal text-muted">@{user.username}</span></p><p className="mt-1 text-xs text-muted">{user.isActive ? 'Active' : 'Inactive'}</p></div>
                <label className="flex items-center gap-2 text-sm font-semibold">Role
                  <select className="field w-auto py-2" value={user.role} onChange={(event) => void changeRole(user.id, event.target.value as AdminUser['role'])}>
                    <option value="MEMBER">Member</option><option value="MOD">Moderator</option><option value="ADMIN">Admin</option>
                  </select>
                </label>
              </article>
            ))}
            {!users.length && <div className="panel p-6 text-sm text-muted">No members on this page.</div>}
          </div>
        )}
      </section>
    </main>
  );
}
