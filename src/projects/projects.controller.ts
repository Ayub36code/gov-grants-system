import {
  Controller, Get, Post, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { CreateMilestoneDto, UpdateMilestoneDto, AddEvidenceDto } from './dto/create-milestone.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Projects')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'projects', version: '1' })
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: 'List all projects with district/status filters' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('district') district?: string,
    @Query('status') status?: string,
  ) {
    return this.projectsService.findAll(pagination, { district, status });
  }

  @Get('inactive')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Get inactive/stalled projects (no update in 30 days)' })
  getInactive() {
    return this.projectsService.getInactiveProjects();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get project with milestones and evidence' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.projectsService.findOne(id);
  }

  @Patch(':id/start')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Mark project as started' })
  start(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.projectsService.startProject(id, userId);
  }

  @Post(':id/milestones')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Add a milestone to a project' })
  addMilestone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateMilestoneDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.projectsService.addMilestone(id, dto, userId);
  }

  @Patch(':id/milestones/:milestoneId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Update milestone progress and completion' })
  updateMilestone(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.projectsService.updateMilestone(id, milestoneId, dto, userId);
  }

  @Patch(':id/milestones/:milestoneId/complete')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Mark milestone as 100% complete' })
  completeMilestone(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.projectsService.completeMilestone(id, milestoneId, userId);
  }

  @Post(':id/evidence')
  @Roles(UserRole.GROUP_LEADER, UserRole.GROUP_MEMBER, UserRole.DISTRICT_OFFICER)
  @ApiOperation({ summary: 'Upload evidence (image/video/doc/receipt/GPS)' })
  addEvidence(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddEvidenceDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.projectsService.addEvidence(id, dto, userId);
  }
}
