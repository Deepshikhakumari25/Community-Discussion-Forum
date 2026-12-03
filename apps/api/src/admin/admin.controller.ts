import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { UserRole } from '@forum/shared/prisma';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CreateAnnouncementDto, SetUserRoleDto } from './dto/admin.dto';
import { AdminService } from './admin.service';
import { SearchIndexService } from '../search/search-index.service';

@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly searchIndex: SearchIndexService,
  ) {}

  @Get('users')
  users(@Query('page') page?: string) {
    return this.admin.listUsers(page);
  }

  @Patch('users/:id/role')
  setRole(
    @Param('id') id: string,
    @Body() input: SetUserRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.admin.setRole(id, input.role, user.sub);
  }

  @Post('announcements')
  announce(
    @Body() input: CreateAnnouncementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.admin.announce(input, user.sub);
  }

  @Post('search/reconcile')
  reconcileSearchIndex() {
    return this.searchIndex.reconcile();
  }
}
