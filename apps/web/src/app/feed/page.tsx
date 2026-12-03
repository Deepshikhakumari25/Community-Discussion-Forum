'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { api, PostItem } from '@/lib/api';
import { SafeMarkdown } from '@/components/safe-markdown';

export default function FeedPage() {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api<{ items: PostItem[] }>(`/posts${search ? `?q=${encodeURIComponent(search)}` : ''}`)
      .then((result) => { if (active) setPosts(result.items); })
      .catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(query.trim());
  }

  async function toggleBookmark(postId: string) {
    try {
      await api(`/posts/${postId}/bookmark`, { method: 'POST' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign in to save posts.');
    }
  }

  return (
    <main className="shell py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold uppercase tracking-[.15em] text-forest">The community</p><h1 className="mt-2 text-4xl font-black tracking-tight">Explore discussions</h1><p className="mt-2 text-muted">Fresh perspectives from people who care.</p></div>
        <Link href="/posts/new" className="button-primary">＋ Start a discussion</Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
        <section>
          <form onSubmit={submitSearch} className="mb-5 flex gap-2">
            <input className="field" placeholder="Search posts and discussions..." value={query} onChange={(event) => setQuery(event.target.value)} />
            <button className="rounded-xl border border-[#dfe6df] bg-white px-5 font-bold">Search</button>
          </form>
          {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
          {loading ? <div className="panel animate-pulse p-8 text-muted">Loading conversations…</div> : posts.length === 0 ? (
            <div className="panel p-10 text-center"><h2 className="text-xl font-bold">It’s quiet here for now</h2><p className="mt-2 text-muted">Start a conversation and make the first post.</p><Link className="mt-5 inline-block text-sm font-bold text-forest" href="/posts/new">Create a post →</Link></div>
          ) : <div className="space-y-4">{posts.map((post) => (
            <article key={post.id} className="panel p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 text-xs font-semibold text-muted">
                <span>{post.category?.name ?? 'Community'} <span className="px-1">·</span> @{post.author.username}</span>
                <time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleDateString()}</time>
              </div>
              <Link href={`/posts/${post.id}`}><h2 className="mt-3 text-xl font-bold leading-snug hover:text-forest">{post.title}</h2></Link>
              <SafeMarkdown className="markdown-content mt-2 line-clamp-3 text-sm leading-7 text-muted">{post.body}</SafeMarkdown>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">{post.tags.map(({ tag }) => <span key={tag.slug} className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-muted">#{tag.name}</span>)}</div>
                <div className="flex items-center gap-4 text-sm text-muted"><span>↑ {post._count.votes}</span><Link href={`/posts/${post.id}`}>◯ {post._count.comments} replies</Link><button onClick={() => void toggleBookmark(post.id)} aria-label="Bookmark post">♧ Save</button></div>
              </div>
            </article>
          ))}</div>}
        </section>
        <aside className="hidden space-y-4 lg:block">
          <div className="panel p-5"><h2 className="font-bold">Make yourself at home</h2><p className="mt-2 text-sm leading-6 text-muted">Ask questions, share what you know, and help keep conversations thoughtful.</p><Link href="/register" className="mt-4 inline-block text-sm font-bold text-forest">Join the community →</Link></div>
          <div className="panel p-5"><h2 className="font-bold">Popular spaces</h2><ul className="mt-3 space-y-3 text-sm text-muted"><li>✦ General</li><li>⌘ Technology</li><li>✎ Ideas & feedback</li></ul></div>
        </aside>
      </div>
    </main>
  );
}
