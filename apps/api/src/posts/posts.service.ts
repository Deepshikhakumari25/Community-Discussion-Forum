import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { NotificationType, Prisma, VoteType } from '@forum/shared/prisma';
import { PrismaService } from '../prisma.service';
import { AuthenticatedUser } from '../auth/auth.types';
import {
  CreateCommentDto,
  CreatePostDto,
  FeedQueryDto,
} from './dto/post.dto';
import { SearchIndexService } from '../search/search-index.service';
import { WebhooksService } from '../webhooks/webhooks.service';

const postInclude = {
  author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
  category: true,
  tags: { include: { tag: true } },
  _count: { select: { comments: true, votes: true, bookmarks: true } },
} satisfies Prisma.PostInclude;

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly searchIndex?: SearchIndexService,
    @Optional() private readonly webhooks?: WebhooksService,
  ) {}

  async feed(query: FeedQueryDto, userId?: string) {
    const page = Math.max(1, Math.min(100_000, Number(query.page) || 1));
    const baseWhere: Prisma.PostWhereInput = {
      deletedAt: null,
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.tag ? { tags: { some: { tag: { slug: slugify(query.tag) } } } } : {}),
    };
    const indexed = query.q
      ? await this.searchIndex?.search(query.q, page, query.category, query.tag)
      : null;
    const textFilter: Prisma.PostWhereInput = query.q && !indexed
      ? {
          OR: [
            { title: { contains: query.q, mode: 'insensitive' } },
            { body: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {};
    const where = { ...baseWhere, ...textFilter };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.post.findMany({
        where: { ...baseWhere, ...(indexed ? { id: { in: indexed.ids } } : textFilter) },
        include: {
          ...postInclude,
          ...(userId ? { votes: { where: { userId }, select: { type: true } } } : {}),
        },
        orderBy: indexed ? undefined : { createdAt: 'desc' },
        skip: (page - 1) * 20,
        take: 20,
      }),
      this.prisma.post.count({ where }),
    ]);
    const orderedItems = indexed
      ? indexed.ids.flatMap((id) => {
          const item = items.find(({ id: itemId }) => itemId === id);
          return item ? [item] : [];
        })
      : items;
    const resultTotal = indexed?.total ?? total;
    return { items: orderedItems, page, pageSize: 20, total: resultTotal, hasMore: page * 20 < resultTotal };
  }

  async getPost(id: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, deletedAt: null },
      include: {
        ...postInclude,
        comments: {
          where: { deletedAt: null, parentId: null },
          include: {
            author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
            replies: {
              where: { deletedAt: null },
              include: {
                author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }

  async createPost(input: CreatePostDto, userId: string) {
    if (input.categoryId) await this.ensureCategory(input.categoryId);
    const tags = await this.resolveTags(input.tags ?? []);
    const post = await this.prisma.post.create({
      data: {
        title: input.title.trim(),
        body: input.body,
        authorId: userId,
        ...(input.categoryId ? { categoryId: input.categoryId } : {}),
        tags: { create: tags.map((tagId) => ({ tagId })) },
      },
      include: postInclude,
    });
    await this.searchIndex?.indexPost(post);
    await this.webhooks?.dispatch('POST_CREATED', {
      id: post.id,
      title: post.title,
      body: post.body,
      author: post.author.username,
      createdAt: post.createdAt.toISOString(),
    });
    await this.notifyMentions(`${post.title}\n${post.body}`, userId, `/posts/${post.id}`);
    return post;
  }

  async updatePost(id: string, input: CreatePostDto, user: AuthenticatedUser) {
    const existing = await this.requirePost(id);
    if (existing.authorId !== user.sub && user.role === 'MEMBER') {
      throw new ForbiddenException('You can only edit your own posts');
    }
    if (input.categoryId) await this.ensureCategory(input.categoryId);
    const tags = await this.resolveTags(input.tags ?? []);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.postTag.deleteMany({ where: { postId: id } });
      return tx.post.update({
        where: { id },
        data: {
          title: input.title.trim(),
          body: input.body,
          categoryId: input.categoryId ?? null,
          tags: { create: tags.map((tagId) => ({ tagId })) },
        },
        include: postInclude,
      });
    });
    await this.searchIndex?.indexPost(updated);
    await this.webhooks?.dispatch('POST_UPDATED', {
      id: updated.id,
      title: updated.title,
      body: updated.body,
      author: updated.author.username,
      updatedAt: updated.updatedAt.toISOString(),
    });
    await this.notifyMentions(`${updated.title}\n${updated.body}`, user.sub, `/posts/${updated.id}`);
    return updated;
  }

  async deletePost(id: string, user: AuthenticatedUser) {
    const post = await this.requirePost(id);
    if (post.authorId !== user.sub && user.role === 'MEMBER') {
      throw new ForbiddenException('You can only delete your own posts');
    }
    const deletedAt = new Date();
    await this.prisma.post.update({ where: { id }, data: { deletedAt } });
    await this.searchIndex?.removePost(id);
    await this.webhooks?.dispatch('POST_DELETED', { id, deletedAt: deletedAt.toISOString() });
    return { success: true };
  }

  async createComment(postId: string, input: CreateCommentDto, userId: string) {
    const post = await this.requirePost(postId);
    let parentAuthorId: string | null = null;
    if (input.parentId) {
      const parent = await this.prisma.comment.findFirst({
        where: { id: input.parentId, postId, deletedAt: null },
        select: { id: true, authorId: true },
      });
      if (!parent) throw new NotFoundException('Parent comment not found on this post');
      parentAuthorId = parent.authorId;
    }
    const comment = await this.prisma.comment.create({
      data: {
        postId,
        authorId: userId,
        body: input.body,
        parentId: input.parentId,
      },
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
    });
    await this.webhooks?.dispatch('COMMENT_CREATED', {
      id: comment.id,
      postId,
      body: comment.body,
      author: comment.author.username,
      createdAt: comment.createdAt.toISOString(),
    });
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    const recipients = new Map<string, NotificationType>();
    if (post.authorId !== userId) recipients.set(post.authorId, NotificationType.REPLY);
    if (parentAuthorId && parentAuthorId !== userId) {
      recipients.set(parentAuthorId, NotificationType.REPLY);
    }
    const mentionedUsers = await this.findMentionedUsers(input.body, userId);
    for (const mentioned of mentionedUsers) {
      recipients.set(mentioned.id, NotificationType.MENTION);
    }
    if (recipients.size > 0) {
      const title =
        input.parentId ? 'New reply in a conversation' : 'New reply to your post';
      await this.prisma.notification.createMany({
        data: [...recipients].map(([recipientId, type]) => ({
          recipientId,
          actorId: userId,
          type,
          title: type === NotificationType.MENTION ? 'You were mentioned' : title,
          body: `${actor?.username ?? 'A member'} replied to a discussion`,
          link: `/posts/${postId}`,
        })),
      });
    }
    return comment;
  }

  private async notifyMentions(content: string, actorId: string, link: string) {
    const users = await this.findMentionedUsers(content, actorId);
    if (users.length === 0) return;
    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { username: true },
    });
    await this.prisma.notification.createMany({
      data: users.map(({ id }) => ({
        recipientId: id,
        actorId,
        type: NotificationType.MENTION,
        title: 'You were mentioned',
        body: `${actor?.username ?? 'A member'} mentioned you in a discussion`,
        link,
      })),
    });
  }

  private async findMentionedUsers(content: string, actorId: string) {
    const usernames = [...new Set(
      [...content.matchAll(/@([a-zA-Z0-9_]{3,24})/g)].map((match) => match[1]),
    )];
    if (usernames.length === 0) return [];
    return this.prisma.user.findMany({
      where: { username: { in: usernames }, isActive: true, id: { not: actorId } },
      select: { id: true },
    });
  }

  async vote(postId: string, type: VoteType, userId: string) {
    await this.requirePost(postId);
    const vote = await this.prisma.vote.upsert({
      where: { userId_postId: { userId, postId } },
      create: { userId, postId, type },
      update: { type },
    });
    const totalVotes = await this.prisma.vote.count({ where: { postId } });
    return { ...vote, totalVotes };
  }

  async removeVote(postId: string, userId: string) {
    await this.prisma.vote.deleteMany({ where: { postId, userId } });
    return { success: true };
  }

  async toggleBookmark(postId: string, userId: string) {
    await this.requirePost(postId);
    const where = { userId_postId: { userId, postId } };
    const current = await this.prisma.bookmark.findUnique({ where });
    if (current) {
      await this.prisma.bookmark.delete({ where });
      return { bookmarked: false };
    }
    await this.prisma.bookmark.create({ data: { userId, postId } });
    return { bookmarked: true };
  }

  async bookmarks(userId: string) {
    return this.prisma.bookmark.findMany({
      where: { userId, post: { deletedAt: null } },
      include: { post: { include: postInclude } },
      orderBy: { createdAt: 'desc' },
    });
  }

  categories() {
    return this.prisma.category.findMany({ orderBy: { name: 'asc' } });
  }

  private async ensureCategory(id: string) {
    const category = await this.prisma.category.findUnique({ where: { id }, select: { id: true } });
    if (!category) throw new NotFoundException('Category not found');
  }

  private async resolveTags(input: string[]) {
    const names = [...new Set(input.map((name) => name.trim().slice(0, 32)).filter(Boolean))];
    const resolved = [];
    for (const name of names) {
      const slug = slugify(name);
      if (!slug) continue;
      const tag = await this.prisma.tag.upsert({
        where: { slug },
        create: { name, slug },
        update: {},
        select: { id: true },
      });
      resolved.push(tag.id);
    }
    return resolved;
  }

  private async requirePost(id: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, authorId: true },
    });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }
}
