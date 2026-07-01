import {
  Controller, Get, Post, Body, Param, Query,
  UseGuards, ParseUUIDPipe, Headers,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { WithdrawalsService } from './withdrawals.service';
import { CreateWithdrawalDto, ApproveWithdrawalDto } from './dto/create-withdrawal.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@ApiTags('Withdrawals')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'withdrawals', version: '1' })
export class WithdrawalsController {
  constructor(private readonly withdrawalsService: WithdrawalsService) {}

  @Post()
  @Roles(UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Create withdrawal request (Group Leader only)' })
  create(@Body() dto: CreateWithdrawalDto, @CurrentUser('id') userId: string) {
    return this.withdrawalsService.createRequest(dto, userId);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.GOVERNMENT_ADMIN, UserRole.FINANCIAL_OFFICER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List all withdrawal requests' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('walletId') walletId?: string,
    @Query('status') status?: string,
  ) {
    return this.withdrawalsService.findAll(pagination, { walletId, status });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get withdrawal request details and per-member approval status' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.withdrawalsService.findOne(id);
  }

  @Post('approve/:tokenId')
  @Roles(UserRole.GROUP_MEMBER, UserRole.GROUP_LEADER)
  @ApiOperation({ summary: 'Member approves or rejects using their unique token' })
  processApproval(
    @Param('tokenId', ParseUUIDPipe) tokenId: string,
    @Body() dto: ApproveWithdrawalDto,
    @CurrentUser('id') memberId: string,
    @Headers('x-forwarded-for') ipAddress: string,
    @Headers('x-device-id') deviceId: string,
  ) {
    return this.withdrawalsService.processApproval(
      tokenId, dto.token, dto.decision, dto.reason,
      memberId, ipAddress, deviceId,
    );
  }

  @Post(':id/disburse')
  @Roles(UserRole.FINANCIAL_OFFICER, UserRole.GOVERNMENT_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Disburse fully approved withdrawal (Financial Officer)' })
  disburse(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.withdrawalsService.disburse(id, userId);
  }
}
