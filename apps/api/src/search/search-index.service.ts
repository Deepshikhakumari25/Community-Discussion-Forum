import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

const INDEX_UID = 'posts';

interface SearchDocument {
  id: string;
  title: string;
  body: string;
  authorUsername: string;
  categorySlug: string | null;
  tags: string[];
  createdAt: number;
}

interface SearchResult {
  ids: string[];
  total: number;
}

interface MeiliTask {
  taskUid: number;
}

@Injectable()
export class SearchIndexService {
  private readonly logger = new Logger(SearchIndexService.name);
  private indexReady: Promise<void> | null = null;
  private lastWarningAt = 0;
  private readonly host = (process.env.MEILI_HOST ?? '').replace(/\/+$/, '');
  private readonly key = process.env.MEILI_MASTER_KEY;

  constructor(private readonly prisma: PrismaService) {}

  async indexPost(post: {
    id: string;
    title: string;
    body: string;
    createdAt: Date;
    author: { username: string };
    category: { slug: string } | null;
    tags: { tag: { slug: string } }[];
  }) {
    if (!this.host) return;
    const document: SearchDocument = {
      id: post.id,
      title: post.title,
      body: post.body,
      authorUsername: post.author.username,
      categorySlug: post.category?.slug ?? null,
      tags: post.tags.map(({ tag }) => tag.slug),
      createdAt: post.createdAt.getTime(),
    };
    try {
      await this.ensureIndex();
      const task = await this.request<MeiliTask>(
        `/indexes/${INDEX_UID}/documents`,
        'POST',
        [document],
      );
      await this.waitForTask(task.taskUid);
    } catch (error) {
      this.warnUnavailable(error);
    }
  }

  async removePost(id: string) {
    if (!this.host) return;
    try {
      await this.ensureIndex();
      const task = await this.request<MeiliTask>(
        `/indexes/${INDEX_UID}/documents/${encodeURIComponent(id)}`,
        'DELETE',
      );
      await this.waitForTask(task.taskUid);
    } catch (error) {
      this.warnUnavailable(error);
    }
  }

  async search(
    query: string,
    page: number,
    category?: string,
    tag?: string,
  ): Promise<SearchResult | null> {
    if (!this.host) return null;
    const filters = [
      ...(category ? [`categorySlug = ${JSON.stringify(category)}`] : []),
      ...(tag
        ? [`tags = ${JSON.stringify(tag.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40))}`]
        : []),
    ];
    try {
      await this.ensureIndex();
      const result = await this.request<{
        hits: { id: string }[];
        estimatedTotalHits: number;
      }>(`/indexes/${INDEX_UID}/search`, 'POST', {
        q: query,
        limit: 20,
        offset: (page - 1) * 20,
        ...(filters.length ? { filter: filters } : {}),
      });
      if (result.estimatedTotalHits === 0) return null;
      return { ids: result.hits.map(({ id }) => id), total: result.estimatedTotalHits };
    } catch (error) {
      this.warnUnavailable(error);
      return null;
    }
  }

  async reconcile() {
    if (!this.host) throw new Error('Meilisearch is not configured');
    await this.ensureIndex();

    const activeIds = new Set<string>();
    let indexed = 0;
    let cursor: string | undefined;
    while (true) {
      const posts = await this.prisma.post.findMany({
        where: { deletedAt: null },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: {
          author: { select: { username: true } },
          category: { select: { slug: true } },
          tags: { include: { tag: { select: { slug: true } } } },
        },
      });
      if (!posts.length) break;

      for (const post of posts) activeIds.add(post.id);
      const task = await this.request<MeiliTask>(
        `/indexes/${INDEX_UID}/documents`,
        'POST',
        posts.map((post): SearchDocument => ({
          id: post.id,
          title: post.title,
          body: post.body,
          authorUsername: post.author.username,
          categorySlug: post.category?.slug ?? null,
          tags: post.tags.map(({ tag }) => tag.slug),
          createdAt: post.createdAt.getTime(),
        })),
      );
      await this.waitForTask(task.taskUid);
      indexed += posts.length;
      cursor = posts[posts.length - 1].id;
    }

    let removed = 0;
    let offset = 0;
    const indexedIds = new Set<string>();
    while (true) {
      const page = await this.request<{
        results: { id: string }[];
        total: number;
      }>(`/indexes/${INDEX_UID}/documents?fields=id&limit=1000&offset=${offset}`, 'GET');
      for (const { id } of page.results) indexedIds.add(id);
      offset += page.results.length;
      if (!page.results.length || offset >= page.total) break;
    }

    const staleIds = [...indexedIds].filter((id) => !activeIds.has(id));
    for (let start = 0; start < staleIds.length; start += 1000) {
      const candidates = staleIds.slice(start, start + 1000);
      const stillActive = await this.prisma.post.findMany({
        where: { id: { in: candidates }, deletedAt: null },
        select: { id: true },
      });
      const activeBatch = new Set(stillActive.map(({ id }) => id));
      const confirmedStale = candidates.filter((id) => !activeBatch.has(id));
      if (!confirmedStale.length) continue;
      const task = await this.request<MeiliTask>(
        `/indexes/${INDEX_UID}/documents/delete-batch`,
        'POST',
        confirmedStale,
      );
      await this.waitForTask(task.taskUid);
      removed += confirmedStale.length;
    }

    return { indexed, removed };
  }

  private async ensureIndex() {
    if (!this.indexReady) {
      this.indexReady = (async () => {
        const headers = this.headers();
        const existing = await fetch(`${this.host}/indexes/${INDEX_UID}`, { headers });
        if (existing.status === 404) {
          const created = await fetch(`${this.host}/indexes`, {
            method: 'POST',
            headers: this.headers(true),
            body: JSON.stringify({ uid: INDEX_UID, primaryKey: 'id' }),
          });
          if (!created.ok && created.status !== 409) {
            throw new Error(`Meilisearch index creation returned HTTP ${created.status}`);
          }
          if (created.ok) {
            const task = await created.json() as MeiliTask;
            await this.waitForTask(task.taskUid);
          }
        } else if (!existing.ok) {
          throw new Error(`Meilisearch index lookup returned HTTP ${existing.status}`);
        }

        const settings = await fetch(`${this.host}/indexes/${INDEX_UID}/settings`, {
          method: 'PATCH',
          headers: this.headers(true),
          body: JSON.stringify({
            searchableAttributes: ['title', 'body', 'authorUsername'],
            filterableAttributes: ['categorySlug', 'tags'],
            sortableAttributes: ['createdAt'],
          }),
        });
        if (!settings.ok) {
          throw new Error(`Meilisearch index configuration returned HTTP ${settings.status}`);
        }
        await this.waitForTask((await settings.json() as MeiliTask).taskUid);
      })().catch((error: unknown) => {
        this.indexReady = null;
        throw error;
      });
    }
    return this.indexReady;
  }

  private async request<T = unknown>(path: string, method: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.host}${path}`, {
      method,
      headers: this.headers(body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`Meilisearch request returned HTTP ${response.status}`);
    return response.json() as Promise<T>;
  }

  private async waitForTask(taskUid: number) {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const task = await this.request<{ status: string; error?: { message?: string } }>(
        `/tasks/${taskUid}`,
        'GET',
      );
      if (task.status === 'succeeded') return;
      if (task.status === 'failed' || task.status === 'canceled') {
        throw new Error(`Meilisearch task ${task.status}: ${task.error?.message ?? 'unknown error'}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Meilisearch task timed out');
  }

  private headers(json = false) {
    return {
      ...(json ? { 'content-type': 'application/json' } : {}),
      ...(this.key ? { authorization: `Bearer ${this.key}` } : {}),
    };
  }

  private warnUnavailable(error: unknown) {
    const now = Date.now();
    if (now - this.lastWarningAt < 60_000) return;
    this.lastWarningAt = now;
    this.logger.warn(
      `Meilisearch is unavailable; PostgreSQL search remains active (${error instanceof Error ? error.message : 'unknown error'})`,
    );
  }
}
