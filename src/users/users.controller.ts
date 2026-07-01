import {
  Controller, Get, Put, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

const Roles = (...roles: UserRole[]) => {
  const { SetMetadata } = require('@nestjs/common');
  return SetMetadata('roles', roles);
};

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'List all users' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('district') district?: string,
  ) {
    return this.usersService.findAll(pagination, { role, status, district });
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get my own profile' })
  getProfile(@CurrentUser() user: any) {
    return this.usersService.findOne(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user by ID' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @Put('profile')
  @ApiOperation({ summary: 'Update my own profile' })
  updateProfile(@CurrentUser('id') userId: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(userId, dto, userId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update any user (admin)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.usersService.update(id, dto, actorId);
  }

  @Patch(':id/role')
  @ApiOperation({ summary: 'Change user role' })
  changeRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('role') role: UserRole,
    @CurrentUser('id') actorId: string,
  ) {
    return this.usersService.changeRole(id, role, actorId);
  }

  @Patch(':id/suspend')
  @ApiOperation({ summary: 'Suspend a user' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.usersService.suspend(id, reason, actorId);
  }

  @Patch(':id/activate')
  @ApiOperation({ summary: 'Re-activate a suspended user' })
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') actorId: string) {
    return this.usersService.activate(id, actorId);
  }

  @Patch(':id/blacklist')
  @ApiOperation({ summary: 'Blacklist a user' })
  blacklist(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Body('evidence') evidence: any,
    @CurrentUser('id') actorId: string,
  ) {
    return this.usersService.blacklist(id, reason, evidence, actorId);
  }
}
