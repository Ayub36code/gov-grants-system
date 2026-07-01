import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';

@ApiTags('Analytics')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'analytics', version: '1' })
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'System-wide overview dashboard' })
  getOverview() { return this.analyticsService.getSystemOverview(); }

  @Get('districts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.DISTRICT_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'District performance dashboard' })
  getDistricts() { return this.analyticsService.getDistrictDashboard(); }

  @Get('group-rankings')
  @ApiOperation({ summary: 'Ranked list of top-performing groups' })
  getGroupRankings(
    @Query('categoryId') categoryId?: string,
    @Query('district') district?: string,
  ) { return this.analyticsService.getGroupRankings(categoryId, district); }

  @Get('grant-utilization')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.MINISTRY_OFFICER, UserRole.FINANCIAL_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Grant utilization and disbursement report' })
  getGrantUtilization() { return this.analyticsService.getGrantUtilizationReport(); }

  @Get('fraud-risk')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Fraud risk report — flagged entities' })
  getFraudRisk() { return this.analyticsService.getFraudRiskReport(); }

  @Get('categories')
  @ApiOperation({ summary: 'Category-wise summary — groups, grants, funding' })
  getCategorySummary() { return this.analyticsService.getCategorySummary(); }
}
