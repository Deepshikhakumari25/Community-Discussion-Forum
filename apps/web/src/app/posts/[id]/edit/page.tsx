'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, getSessionUser, PostItem } from '@/lib/api';

export default function EditPostPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [post, setPost] = useState<PostItem | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    Promise.all([api<PostItem & { author: { id: string } }>(`/posts/${params.id}`), api<{ id: string; name: string }[]>('/categories')])
      .then(([result, available]) => {
        if (result.author.id !== getSessionUser()?.id) {
          setError('Only the post author can edit this discussion.');
          return;
        }
        setPost(result);
        setCategories(available);
      })
      .catch((cause: Error) => setError(cause.message));
  }, [params.id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!post) return;
    setPending(true);
    setError('');
    const values = new FormData(event.currentTarget);
    try {
      await api(`/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: values.get('title'),
          body: values.get('body'),
          categoryId: values.get('categoryId') || undefined,
          tags: String(values.get('tags') ?? '').split(',').map((tag) => tag.trim()).filter(Boolean),
        }),
      });
      router.push(`/posts/${post.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to update discussion'); }
    finally { setPending(false); }
  }

  if (!post && !error) return <main className="shell py-10"><div className="panel p-8 text-muted">Loading discussion…</div></main>;
  return (
    <main className="shell max-w-3xl py-10">
      <Link href={post ? `/posts/${post.id}` : '/feed'} className="text-sm font-bold text-forest">← Back to discussion</Link>
      <h1 className="mt-3 text-4xl font-black tracking-tight">Edit discussion</h1>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {post && <form className="panel mt-6 space-y-5 p-6" onSubmit={submit}>
        <label className="block text-sm font-bold">Title<input className="field mt-2" name="title" defaultValue={post.title} required minLength={5} maxLength={180} /></label>
        <label className="block text-sm font-bold">Category<select className="field mt-2" name="categoryId" defaultValue={post.category?.id ?? ''}><option value="">General discussion</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label className="block text-sm font-bold">Post<textarea className="field mt-2 min-h-56" name="body" defaultValue={post.body} required maxLength={30000} /></label>
        <label className="block text-sm font-bold">Tags<input className="field mt-2" name="tags" defaultValue={post.tags.map(({ tag }) => tag.name).join(', ')} /></label>
        <div className="flex justify-end"><button className="button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</button></div>
      </form>}
    </main>
  );
}
