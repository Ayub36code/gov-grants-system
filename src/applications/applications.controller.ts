import {
  Controller, Get, Post, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto, ReviewApplicationDto } from './dto/create-application.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Applications')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'applications', version: '1' })
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  @Roles(UserRole.GROUP_LEADER, UserRole.GROUP_MEMBER)
  @ApiOperation({ summary: 'Create a new grant application' })
  create(@Body() dto: CreateApplicationDto, @CurrentUser('id') userId: string) {
    return this.applicationsService.create(dto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'List applications with filters' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('grantId') grantId?: string,
    @Query('groupId') groupId?: string,
    @Query('status') status?: string,
  ) {
    return this.applicationsService.findAll(pagination, { grantId, groupId, status });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get application details' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.applicationsService.findOne(id);
  }

  @Patch(':id/submit')
  @Roles(UserRole.GROUP_LEADER, UserRole.GROUP_MEMBER)
  @ApiOperation({ summary: 'Submit draft application for review' })
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.applicationsService.submit(id, userId);
  }

  @Post(':id/review')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Score and review an application' })
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewApplicationDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.applicationsService.review(id, dto, userId);
  }

  @Patch(':id/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Approve application — creates wallet and project' })
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.applicationsService.approve(id, userId);
  }

  @Patch(':id/reject')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Reject an application with reason' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('reason') reason: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.applicationsService.reject(id, reason, userId);
  }
}
