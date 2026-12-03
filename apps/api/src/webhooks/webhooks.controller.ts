import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateWebhookDto } from './webhook.dto';
import { WebhooksService } from './webhooks.service';

@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post()
  register(@Body() input: CreateWebhookDto, @CurrentUser() user: AuthenticatedUser) {
    return this.webhooks.register(input, user.sub);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.webhooks.list(user.sub);
  }

  @Get(':id/deliveries')
  deliveries(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.webhooks.deliveries(id, user.sub);
  }

  @Delete(':id')
  deactivate(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.webhooks.deactivate(id, user.sub);
  }
}
