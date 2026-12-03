import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { VoteType } from '@forum/shared/prisma';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Public } from '../auth/public.decorator';
import { CreateCommentDto, CreatePostDto, FeedQueryDto } from './dto/post.dto';
import { PostsService } from './posts.service';

@Controller()
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Public()
  @Get('posts')
  feed(@Query() query: FeedQueryDto, @CurrentUser() user?: AuthenticatedUser) {
    return this.posts.feed(query, user?.sub);
  }

  @Public()
  @Get('posts/:id')
  getPost(@Param('id') id: string) {
    return this.posts.getPost(id);
  }

  @Post('posts')
  createPost(@Body() input: CreatePostDto, @CurrentUser() user: AuthenticatedUser) {
    return this.posts.createPost(input, user.sub);
  }

  @Patch('posts/:id')
  updatePost(
    @Param('id') id: string,
    @Body() input: CreatePostDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posts.updatePost(id, input, user);
  }

  @Delete('posts/:id')
  deletePost(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.posts.deletePost(id, user);
  }

  @Post('posts/:id/comments')
  comment(
    @Param('id') id: string,
    @Body() input: CreateCommentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posts.createComment(id, input, user.sub);
  }

  @Post('posts/:id/votes/:type')
  vote(
    @Param('id') id: string,
    @Param('type') type: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!Object.values(VoteType).includes(type as VoteType)) {
      throw new BadRequestException('Vote type must be UP or DOWN');
    }
    return this.posts.vote(id, type as VoteType, user.sub);
  }

  @Delete('posts/:id/votes')
  removeVote(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.posts.removeVote(id, user.sub);
  }

  @Post('posts/:id/bookmark')
  bookmark(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.posts.toggleBookmark(id, user.sub);
  }

  @Get('bookmarks')
  bookmarks(@CurrentUser() user: AuthenticatedUser) {
    return this.posts.bookmarks(user.sub);
  }

  @Public()
  @Get('categories')
  categories() {
    return this.posts.categories();
  }
}
