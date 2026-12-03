'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface PublicProfile {
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  role: string;
  createdAt: string;
  posts: { id: string; title: string; createdAt: string }[];
  _count: { posts: number; comments: number };
}

export default function MemberProfilePage() {
  const { username } = useParams<{ username: string }>();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<PublicProfile>(`/users/${encodeURIComponent(username)}`).then(setProfile).catch((cause: Error) => setError(cause.message));
  }, [username]);

  if (error) return <main className="shell py-10"><p role="alert" className="panel p-6 text-red-700">{error}</p></main>;
  if (!profile) return <main className="shell py-10"><div className="panel p-8 text-muted">Loading member…</div></main>;
  return (
    <main className="shell max-w-4xl py-10">
      <section className="panel p-7"><p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Community member</p><h1 className="mt-3 text-4xl font-black">{profile.displayName}</h1><p className="mt-1 text-muted">@{profile.username}</p><p className="mt-4 max-w-2xl whitespace-pre-wrap leading-7 text-muted">{profile.bio || 'This member has not added a bio yet.'}</p><p className="mt-4 text-xs text-muted">{profile._count.posts} posts · {profile._count.comments} comments · joined {new Date(profile.createdAt).toLocaleDateString()}</p></section>
      <h2 className="mt-8 text-2xl font-black">Recent discussions</h2>
      <div className="mt-4 space-y-3">{profile.posts.map((post) => <Link key={post.id} href={`/posts/${post.id}`} className="panel block p-5 hover:border-forest"><h3 className="font-bold">{post.title}</h3><p className="mt-2 text-xs text-muted">{new Date(post.createdAt).toLocaleDateString()}</p></Link>)}{profile.posts.length === 0 && <div className="panel p-6 text-sm text-muted">No public discussions yet.</div>}</div>
    </main>
  );
}
