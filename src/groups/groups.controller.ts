import {
  Controller, Get, Post, Put, Patch, Delete,
  Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { GroupsService } from './groups.service';
import { CreateGroupDto, UpdateGroupDto, AddMemberDto, RemoveMemberDto } from './dto/create-group.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Groups')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'groups', version: '1' })
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Create a new community group' })
  create(@Body() dto: CreateGroupDto, @CurrentUser('id') userId: string) {
    return this.groupsService.create(dto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'List all groups with filters' })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'district', required: false })
  @ApiQuery({ name: 'status', required: false })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('categoryId') categoryId?: string,
    @Query('district') district?: string,
    @Query('status') status?: string,
  ) {
    return this.groupsService.findAll(pagination, { categoryId, district, status });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get group details with members' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.groupsService.findOne(id);
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Update group details' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.update(id, dto, userId);
  }

  @Patch(':id/verify')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Verify a pending group' })
  verify(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.groupsService.verify(id, userId);
  }

  @Post(':id/members')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Add a member to the group' })
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddMemberDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.addMember(id, dto, userId);
  }

  @Delete(':id/members/:memberId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Remove a member from the group' })
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: RemoveMemberDto,
    @CurrentUser('id') actorId: string,
  ) {
    return this.groupsService.removeMember(id, memberId, dto.reason, actorId);
  }

  @Patch(':id/suspend')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Suspend a group' })
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.suspend(id, reason, userId);
  }

  @Patch(':id/blacklist')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN)
  @ApiOperation({ summary: 'Blacklist a fraudulent group' })
  blacklist(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @Body('evidence') evidence: any,
    @CurrentUser('id') userId: string,
  ) {
    return this.groupsService.blacklist(id, reason, evidence, userId);
  }

  @Get(':id/performance')
  @ApiOperation({ summary: 'Get group performance scores' })
  getPerformance(@Param('id', ParseUUIDPipe) id: string) {
    return this.groupsService.getPerformanceScores(id);
  }
}
