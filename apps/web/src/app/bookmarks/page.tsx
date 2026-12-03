'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, PostItem } from '@/lib/api';
import { SafeMarkdown } from '@/components/safe-markdown';

interface BookmarkItem { createdAt: string; post: PostItem }

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<BookmarkItem[]>('/bookmarks')
      .then(setBookmarks)
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  async function remove(postId: string) {
    try {
      await api(`/posts/${postId}/bookmark`, { method: 'POST' });
      setBookmarks((current) => current.filter(({ post }) => post.id !== postId));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update bookmark'); }
  }

  return (
    <main className="shell max-w-4xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Your reading list</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Saved discussions</h1>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {loading ? <div className="panel mt-6 p-8 text-muted">Loading saved posts…</div> : bookmarks.length === 0 ? (
        <div className="panel mt-6 p-8 text-center"><h2 className="font-bold">Nothing saved yet</h2><p className="mt-2 text-sm text-muted">Bookmark a discussion to keep it close.</p><Link className="mt-4 inline-block text-sm font-bold text-forest" href="/feed">Explore discussions →</Link></div>
      ) : <div className="mt-6 space-y-4">{bookmarks.map(({ post }) => <article key={post.id} className="panel p-5">
        <p className="text-xs font-semibold text-muted">{post.category?.name ?? 'Community'} · @{post.author.username}</p>
        <Link href={`/posts/${post.id}`}><h2 className="mt-2 text-xl font-bold hover:text-forest">{post.title}</h2></Link>
        <SafeMarkdown className="markdown-content mt-2 line-clamp-2 text-sm leading-6 text-muted">{post.body}</SafeMarkdown>
        <button onClick={() => void remove(post.id)} className="mt-3 text-sm font-bold text-forest">Remove bookmark</button>
      </article>)}</div>}
    </main>
  );
}
