import {
  Controller, Get, Patch, Post, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { FraudService } from './fraud.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Fraud Detection')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'fraud', version: '1' })
export class FraudController {
  constructor(private readonly fraudService: FraudService) {}

  @Get('alerts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List all fraud alerts' })
  getAlerts(
    @Query() pagination: PaginationDto,
    @Query('isResolved') isResolved?: string,
    @Query('riskLevel') riskLevel?: string,
    @Query('entityType') entityType?: string,
  ) {
    return this.fraudService.getAlerts(pagination, { isResolved, riskLevel, entityType });
  }

  @Patch('alerts/:id/resolve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Resolve a fraud alert' })
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('resolution') resolution: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.fraudService.resolveAlert(id, resolution, userId);
  }

  @Post('check/user/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Run fraud duplicate check on a specific user' })
  checkUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.fraudService.checkUserDuplicates(id);
  }

  @Post('check/withdrawal/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.AUDITOR, UserRole.FINANCIAL_OFFICER)
  @ApiOperation({ summary: 'Run fraud pattern check on a withdrawal request' })
  checkWithdrawal(@Param('id', ParseUUIDPipe) id: string) {
    return this.fraudService.checkWithdrawalPatterns(id);
  }
}
