'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface Profile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  bio: string;
  avatarUrl: string | null;
  role: string;
  createdAt: string;
  _count: { posts: number; comments: number };
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Profile>('/users/me').then(setProfile).catch((cause: Error) => setError(cause.message));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setError('');
    setSaved(false);
    try {
      const updated = await api<Profile>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: values.get('displayName'),
          bio: values.get('bio'),
          avatarUrl: values.get('avatarUrl') || null,
        }),
      });
      setProfile((current) => current ? { ...current, ...updated } : updated);
      setSaved(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save profile'); }
  }

  if (!profile && !error) return <main className="shell py-10"><div className="panel p-8 text-muted">Loading profile…</div></main>;
  return (
    <main className="shell max-w-3xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Your account</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Profile settings</h1>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {profile && <>
        <div className="panel mt-6 flex items-center gap-4 p-5"><div className="grid h-14 w-14 place-items-center rounded-full bg-lime text-xl font-black text-forest">{profile.displayName[0]?.toUpperCase()}</div><div><h2 className="font-bold">{profile.displayName}</h2><p className="text-sm text-muted">@{profile.username} · {profile.role}</p><p className="mt-1 text-xs text-muted">{profile._count.posts} posts · {profile._count.comments} comments · member since {new Date(profile.createdAt).toLocaleDateString()}</p></div></div>
        <form onSubmit={save} className="panel mt-4 space-y-5 p-6">
          <label className="block text-sm font-bold">Display name<input className="field mt-2" name="displayName" defaultValue={profile.displayName} required maxLength={60} /></label>
          <label className="block text-sm font-bold">Email<input className="field mt-2 bg-canvas" value={profile.email} readOnly /></label>
          <label className="block text-sm font-bold">Bio<textarea className="field mt-2 min-h-28" name="bio" defaultValue={profile.bio} maxLength={500} /></label>
          <label className="block text-sm font-bold">Avatar image URL <span className="font-normal text-muted">(HTTPS)</span><input className="field mt-2" name="avatarUrl" type="url" defaultValue={profile.avatarUrl ?? ''} maxLength={2048} /></label>
          {saved && <p role="status" className="text-sm font-semibold text-forest">Profile saved.</p>}
          <div className="flex justify-between"><Link href={`/members/${profile.username}`} className="self-center text-sm font-bold text-forest">View public profile →</Link><button className="button-primary">Save profile</button></div>
        </form>
      </>}
    </main>
  );
}
