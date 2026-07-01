import {
  Controller, Get, Post, Body, Param, Query, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { FinanceService } from './finance.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

class DisburseDto {
  @ApiProperty() @IsUUID() walletId: string;
  @ApiProperty() @IsNumber() @Min(1) amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

@ApiTags('Finance')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'finance', version: '1' })
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Post('disburse')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.FINANCIAL_OFFICER)
  @ApiOperation({ summary: 'Disburse grant funds into a group wallet' })
  disburse(@Body() dto: DisburseDto, @CurrentUser('id') userId: string) {
    return this.financeService.disburseToWallet(dto.walletId, dto.amount, userId, dto.description);
  }

  @Get('wallets/:id')
  @ApiOperation({ summary: 'Get wallet details and balance' })
  getWallet(@Param('id', ParseUUIDPipe) id: string) {
    return this.financeService.getWallet(id);
  }

  @Get('wallets/:id/transactions')
  @ApiOperation({ summary: 'Get full transaction ledger for a wallet' })
  getTransactions(@Param('id', ParseUUIDPipe) id: string, @Query() pagination: PaginationDto) {
    return this.financeService.getTransactions(id, pagination);
  }

  @Get('wallets/:id/reconcile')
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.FINANCIAL_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Reconcile wallet balance against all transactions' })
  reconcile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.financeService.reconcile(id, userId);
  }

  @Get('groups/:groupId/wallets')
  @ApiOperation({ summary: 'Get all wallets for a group' })
  getGroupWallets(@Param('groupId', ParseUUIDPipe) groupId: string) {
    return this.financeService.getWalletByGroup(groupId);
  }

  @Get('budget-analysis/:applicationId')
  @ApiOperation({ summary: 'Budget vs actual spending analysis' })
  getBudgetAnalysis(@Param('applicationId', ParseUUIDPipe) applicationId: string) {
    return this.financeService.getBudgetAnalysis(applicationId);
  }
}
