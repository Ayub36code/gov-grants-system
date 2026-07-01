import {
  Controller, Get, Post, Put, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { GrantsService } from './grants.service';
import { CreateGrantDto, UpdateGrantDto } from './dto/create-grant.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Grants')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'grants', version: '1' })
export class GrantsController {
  constructor(private readonly grantsService: GrantsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Create a new grant program' })
  create(@Body() dto: CreateGrantDto, @CurrentUser('id') userId: string) {
    return this.grantsService.create(dto, userId);
  }

  @Get()
  @ApiOperation({ summary: 'List all grants with filters' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
  ) {
    return this.grantsService.findAll(pagination, { categoryId, status });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get grant details' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.grantsService.findOne(id);
  }

  @Get(':id/stats')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.FINANCIAL_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Grant statistics and budget summary' })
  getStats(@Param('id', ParseUUIDPipe) id: string) {
    return this.grantsService.getStats(id);
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Update grant details' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGrantDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.grantsService.update(id, dto, userId);
  }

  @Patch(':id/publish')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Publish grant (open for applications)' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.grantsService.publish(id, userId);
  }

  @Patch(':id/close')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER)
  @ApiOperation({ summary: 'Close grant (no more applications)' })
  close(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.grantsService.close(id, userId);
  }
}
