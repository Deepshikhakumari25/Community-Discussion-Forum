'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

interface Category { id: string; name: string }

export default function NewPostPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api<Category[]>('/categories').then(setCategories).catch((cause: Error) => setError(cause.message));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const values = new FormData(event.currentTarget);
    try {
      const post = await api<{ id: string }>('/posts', {
        method: 'POST',
        body: JSON.stringify({
          title: values.get('title'),
          body: values.get('body'),
          categoryId: values.get('categoryId') || undefined,
          tags: String(values.get('tags') ?? '').split(',').map((tag) => tag.trim()).filter(Boolean),
        }),
      });
      router.push(`/posts/${post.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to publish post.');
    } finally { setPending(false); }
  }

  return (
    <main className="shell max-w-3xl py-10">
      <p className="text-sm font-bold uppercase tracking-[.15em] text-forest">New conversation</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight">Share what’s on your mind.</h1>
      <form className="panel mt-7 space-y-5 p-6 sm:p-8" onSubmit={submit}>
        <label className="block text-sm font-bold">Title<input className="field mt-2" name="title" required minLength={5} maxLength={180} placeholder="Make it clear and inviting" /></label>
        <label className="block text-sm font-bold">Category<select className="field mt-2" name="categoryId"><option value="">General discussion</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label className="block text-sm font-bold">Your post<textarea className="field mt-2 min-h-56 resize-y" name="body" required maxLength={30000} placeholder="Add context, share your perspective, and give the community something to respond to." /></label>
        <label className="block text-sm font-bold">Tags <span className="font-normal text-muted">(comma separated)</span><input className="field mt-2" name="tags" placeholder="design, advice, discussion" /></label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end"><button className="button-primary" disabled={pending}>{pending ? 'Publishing…' : 'Publish discussion'}</button></div>
      </form>
    </main>
  );
}
