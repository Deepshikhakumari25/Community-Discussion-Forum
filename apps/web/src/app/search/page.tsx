'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api, PostItem } from '@/lib/api';
import { SafeMarkdown } from '@/components/safe-markdown';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PostItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function search(event: FormEvent) {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    setBusy(true);
    setError('');
    setSearched(true);
    try {
      const response = await api<{ items: PostItem[] }>(`/posts?q=${encodeURIComponent(value)}`);
      setResults(response.items);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Search failed'); }
    finally { setBusy(false); }
  }

  return (
    <main className="shell max-w-4xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">Discover</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Search discussions</h1>
      <form onSubmit={search} className="mt-6 flex gap-2"><input className="field" placeholder="Search posts by title or content" value={query} onChange={(event) => setQuery(event.target.value)} /><button className="button-primary" disabled={busy || !query.trim()}>{busy ? 'Searching…' : 'Search'}</button></form>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {searched && !busy && !error && <p className="mt-5 text-sm text-muted">{results.length} result{results.length === 1 ? '' : 's'} on this page.</p>}
      <div className="mt-5 space-y-3">
        {results.map((post) => <article key={post.id} className="panel p-5"><p className="text-xs font-semibold text-muted">{post.category?.name ?? 'Community'} · @{post.author.username}</p><Link href={`/posts/${post.id}`}><h2 className="mt-2 text-xl font-bold hover:text-forest">{post.title}</h2></Link><SafeMarkdown className="markdown-content mt-2 line-clamp-2 text-sm leading-6 text-muted">{post.body}</SafeMarkdown></article>)}
        {searched && !busy && !error && results.length === 0 && <div className="panel p-7 text-center text-sm text-muted">No discussions matched. Try a broader search.</div>}
      </div>
    </main>
  );
}
