'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, getSessionUser } from '@/lib/api';
import { SafeMarkdown } from '@/components/safe-markdown';

interface Comment {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; username: string; displayName: string };
  replies?: Comment[];
}
interface DetailPost {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  author: { id: string; username: string; displayName: string };
  category: { name: string } | null;
  comments: Comment[];
  _count: { votes: number; comments: number };
}

export default function PostDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [post, setPost] = useState<DetailPost | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api<DetailPost>(`/posts/${params.id}`).then(setPost).catch((cause: Error) => setError(cause.message));
  }, [params.id]);

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!post) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setPending(true);
    setError('');
    try {
      await api(`/posts/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          body: values.get('body'),
          parentId: values.get('parentId') || undefined,
        }),
      });
      form.reset();
      setReplyingTo(null);
      const updated = await api<DetailPost>(`/posts/${post.id}`);
      setPost(updated);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to comment'); }
    finally { setPending(false); }
  }

  async function vote(type: 'UP' | 'DOWN') {
    if (!post) return;
    try {
      const result = await api<{ totalVotes: number }>(`/posts/${post.id}/votes/${type}`, { method: 'POST' });
      setPost({ ...post, _count: { ...post._count, votes: result.totalVotes } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to vote'); }
  }

  async function reportContent(path: string) {
    const reason = window.prompt('Reason: SPAM, HARASSMENT, HATE, MISINFORMATION, or OTHER');
    if (!reason) return;
    try {
      await api(path, { method: 'POST', body: JSON.stringify({ reason: reason.trim().toUpperCase() }) });
      setError('');
      setNotice('Report submitted for moderator review.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to submit report'); }
  }

  async function deletePost() {
    if (!post || !window.confirm('Delete this discussion? It will no longer appear in the community feed.')) return;
    try {
      await api(`/posts/${post.id}`, { method: 'DELETE' });
      router.push('/feed');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to delete discussion'); }
  }

  if (error && !post) return <main className="shell py-12"><p role="alert" className="panel p-6 text-red-700">{error}</p><Link className="mt-4 inline-block text-forest" href="/feed">← Back to discussions</Link></main>;
  if (!post) return <main className="shell py-12"><div className="panel p-8 text-muted">Loading discussion…</div></main>;

  return (
    <main className="shell max-w-4xl py-10">
      <Link href="/feed" className="text-sm font-bold text-forest">← All discussions</Link>
      {notice && <p role="status" className="mt-4 rounded-xl bg-[#eaf5e9] p-3 text-sm text-forest">{notice}</p>}
      <article className="panel mt-5 p-6 sm:p-9">
        <p className="text-sm font-semibold text-forest">{post.category?.name ?? 'Community'} <span className="px-1 text-muted">·</span><Link href={`/members/${post.author.username}`} className="text-muted hover:text-forest">@{post.author.username}</Link></p>
        <h1 className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-4xl">{post.title}</h1>
        <SafeMarkdown className="markdown-content mt-6 text-base leading-8 text-[#38463e]">{post.body}</SafeMarkdown>
        <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-[#e6ebe6] pt-5">
          <button onClick={() => void vote('UP')} className="rounded-full border border-[#dfe6df] px-4 py-2 text-sm font-bold hover:bg-canvas">↑ Votes · {post._count.votes}</button>
          <button onClick={() => void vote('DOWN')} className="rounded-full border border-[#dfe6df] px-4 py-2 text-sm font-bold hover:bg-canvas" aria-label="Downvote">↓</button>
          <button onClick={() => void api(`/posts/${post.id}/bookmark`, { method: 'POST' }).catch((cause: Error) => setError(cause.message))} className="rounded-full border border-[#dfe6df] px-4 py-2 text-sm font-bold hover:bg-canvas">♧ Save</button>
          <button onClick={() => setReporting((value) => !value)} className="ml-auto text-sm font-semibold text-muted">Report</button>
          {getSessionUser()?.id === post.author.id && <><Link href={`/posts/${post.id}/edit`} className="text-sm font-bold text-forest">Edit post</Link><button onClick={() => void deletePost()} className="text-sm font-semibold text-red-700">Delete</button></>}
        </div>
        {reporting && <div className="mt-4 rounded-xl bg-canvas p-4"><p className="text-sm text-muted">Choose a reason for moderator review.</p><button className="mt-2 text-sm font-bold text-forest" onClick={() => void reportContent(`/posts/${post.id}/flags`)}>Submit report</button></div>}
      </article>
      <section className="mt-8">
        <h2 className="text-2xl font-black">Conversation <span className="text-muted">({post._count.comments})</span></h2>
        <form onSubmit={addComment} className="panel mt-4 p-5">
          <label className="block text-sm font-bold">Add your perspective<textarea className="field mt-2 min-h-28 resize-y" name="body" required maxLength={10000} placeholder="Keep it kind, curious, and constructive." /></label>
          {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
          <div className="mt-3 flex justify-end"><button className="button-primary" disabled={pending}>{pending ? 'Posting…' : 'Post reply'}</button></div>
        </form>
        <div className="mt-5 space-y-3">
          {post.comments.length === 0 && <div className="panel p-6 text-sm text-muted">No replies yet. Be the first to join in.</div>}
          {post.comments.map((comment) => <article key={comment.id} className="panel p-5">
            <p className="text-sm font-bold">{comment.author.displayName} <span className="font-normal text-muted">@{comment.author.username}</span></p><SafeMarkdown className="markdown-content mt-3 text-sm leading-7">{comment.body}</SafeMarkdown>
            <button onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)} className="mt-3 text-xs font-bold text-forest">Reply</button>
            {replyingTo === comment.id && <form onSubmit={addComment} className="mt-3 space-y-2"><input type="hidden" name="parentId" value={comment.id} /><textarea className="field min-h-20" name="body" required maxLength={10000} placeholder={`Reply to @${comment.author.username}`} /><button className="button-primary" disabled={pending}>{pending ? 'Posting…' : 'Post reply'}</button></form>}
            {comment.replies?.map((reply) => <div key={reply.id} className="ml-4 mt-4 border-l-2 border-[#dce9dc] pl-4"><p className="text-xs font-bold text-forest">{reply.author.displayName} <span className="font-normal text-muted">@{reply.author.username}</span></p><SafeMarkdown className="markdown-content mt-2 text-sm leading-6">{reply.body}</SafeMarkdown><button onClick={() => void reportContent(`/comments/${reply.id}/flags`)} className="mt-2 text-xs text-muted">Report</button></div>)}
            <button onClick={() => void reportContent(`/comments/${comment.id}/flags`)} className="mt-2 text-xs text-muted">Report</button>
          </article>)}
        </div>
      </section>
    </main>
  );
}
