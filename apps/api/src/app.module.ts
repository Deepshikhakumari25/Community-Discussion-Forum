import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { PostsController } from './posts/posts.controller';
import { PostsService } from './posts/posts.service';
import { PrismaService } from './prisma.service';
import { RoomsController } from './rooms/rooms.controller';
import { RoomsService } from './rooms/rooms.service';
import { NotificationsController } from './notifications/notifications.controller';
import { NotificationsService } from './notifications/notifications.service';
import { ModerationController } from './moderation/moderation.controller';
import { ModerationService } from './moderation/moderation.service';
import { UsersController } from './users/users.controller';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { RolesGuard } from './auth/roles.guard';
import { SearchIndexService } from './search/search-index.service';
import { DigestSchedulerService } from './digest/digest-scheduler.service';
import { PasswordRecoveryService } from './auth/password-recovery.service';
import { UploadsController } from './uploads/uploads.controller';
import { UploadsService } from './uploads/uploads.service';
import { WebhooksController } from './webhooks/webhooks.controller';
import { WebhooksService } from './webhooks/webhooks.service';
import { WebhookQueueService } from './webhooks/webhook-queue.service';

@Module({
  imports: [
    JwtModule.register({}),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
  ],
  controllers: [
    AuthController,
    PostsController,
    RoomsController,
    NotificationsController,
    ModerationController,
    UsersController,
    AdminController,
    UploadsController,
    WebhooksController,
  ],
  providers: [
    PrismaService,
    AuthService,
    PostsService,
    RoomsService,
    NotificationsService,
    ModerationService,
    AdminService,
    SearchIndexService,
    DigestSchedulerService,
    PasswordRecoveryService,
    UploadsService,
    WebhooksService,
    WebhookQueueService,
    JwtAuthGuard,
    RolesGuard,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
