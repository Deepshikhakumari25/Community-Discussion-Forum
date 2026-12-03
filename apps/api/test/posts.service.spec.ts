import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { VoteType } from '@forum/shared/prisma';
import { PostsService } from '../src/posts/posts.service';
import { PrismaService } from '../src/prisma.service';

describe('PostsService', () => {
  const prisma = {
    $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    post: {
      findFirst: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    comment: { findFirst: jest.fn(), create: jest.fn() },
    vote: { upsert: jest.fn(), aggregate: jest.fn(), count: jest.fn() },
    bookmark: { findUnique: jest.fn(), create: jest.fn(), delete: jest.fn() },
    roomMember: {},
  };
  const service = new PostsService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('returns a bounded 20-item page with total count', async () => {
    const records = [{ id: 'post-a' }];
    prisma.post.findMany.mockResolvedValue(records);
    prisma.post.count.mockResolvedValue(26);
    await expect(service.feed({ page: '2' })).resolves.toEqual({
      items: records,
      page: 2,
      pageSize: 20,
      total: 26,
      hasMore: false,
    });
  });

  it('rejects edits by a different member', async () => {
    prisma.post.findFirst.mockResolvedValue({ id: 'post-a', authorId: 'owner' });
    await expect(service.updatePost(
      'post-a',
      { title: 'Updated title', body: 'Updated body' },
      { sub: 'other', username: 'other', role: 'MEMBER' },
    )).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not allow a reply to a comment on a different post', async () => {
    prisma.post.findFirst.mockResolvedValue({ id: 'post-a', authorId: 'owner' });
    prisma.comment.findFirst.mockResolvedValue(null);
    await expect(service.createComment(
      'post-a',
      { body: 'A reply', parentId: 'comment-from-another-post' },
      'member',
    )).rejects.toBeInstanceOf(NotFoundException);
  });

  it('upserts one vote per user and post', async () => {
    prisma.post.findFirst.mockResolvedValue({ id: 'post-a', authorId: 'owner' });
    prisma.vote.upsert.mockResolvedValue({ userId: 'member', postId: 'post-a', type: VoteType.UP });
    prisma.vote.count.mockResolvedValue(1);
    await service.vote('post-a', VoteType.UP, 'member');
    expect(prisma.vote.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_postId: { userId: 'member', postId: 'post-a' } },
      update: { type: VoteType.UP },
    }));
  });
});
