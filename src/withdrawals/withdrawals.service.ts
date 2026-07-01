import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { CreateWithdrawalDto } from './dto/create-withdrawal.dto';
import { ApproveWithdrawalDto } from './dto/approve-withdrawal.dto';
import { WithdrawalStatus, UserRole } from '@prisma/client';

@Injectable()
export class WithdrawalsService {
  private readonly logger = new Logger(WithdrawalsService.name);

  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
    private configService: ConfigService,
  ) {}

  // ── Create Withdrawal Request
  async createRequest(
    dto: CreateWithdrawalDto,
    requesterId: string,
  ) {
    // Get wallet with group info
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: dto.walletId },
      include: {
        group: {
          include: {
            members: { where: { isActive: true }, include: { user: true } },
          },
        },
      },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');
    if (!wallet.isActive) throw new BadRequestException('Wallet is not active');

    // Verify requester is group leader
    if (wallet.group.leaderId !== requesterId) {
      throw new ForbiddenException('Only the group leader can request withdrawals');
    }

    // Check group status
    if (wallet.group.status !== 'VERIFIED') {
      throw new BadRequestException('Group must be verified to request withdrawals');
    }

    // Check available balance
    const availableBalance = Number(wallet.balance) - Number(wallet.lockedBalance);
    if (dto.amount > availableBalance) {
      throw new BadRequestException(
        `Insufficient balance. Available: ${availableBalance}, Requested: ${dto.amount}`,
      );
    }

    // Check for pending requests
    const pendingRequest = await this.prisma.withdrawalRequest.findFirst({
      where: { walletId: dto.walletId, status: WithdrawalStatus.PENDING_APPROVAL },
    });
    if (pendingRequest) {
      throw new BadRequestException(
        'There is already a pending withdrawal request for this wallet',
      );
    }

    // Check milestone if provided
    if (dto.milestoneId) {
      const milestone = await this.prisma.milestone.findUnique({
        where: { id: dto.milestoneId },
      });
      if (!milestone) throw new NotFoundException('Milestone not found');
      if (milestone.status !== 'IN_PROGRESS') {
        throw new BadRequestException('Milestone must be in progress to withdraw against it');
      }
    }

    const expiryHours = this.configService.get<number>('APPROVAL_TOKEN_EXPIRY_HOURS', 72);
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);
    const members = wallet.group.members;

    const request = await this.prisma.$transaction(async (tx) => {
      // Create request
      const wr = await tx.withdrawalRequest.create({
        data: {
          walletId: dto.walletId,
          milestoneId: dto.milestoneId,
          requestedById: requesterId,
          amount: dto.amount,
          purpose: dto.purpose,
          budgetBreakdown: dto.budgetBreakdown,
          totalMembers: members.length,
          expiresAt,
        },
      });

      // Lock amount in wallet
      await tx.wallet.update({
        where: { id: dto.walletId },
        data: { lockedBalance: { increment: dto.amount } },
      });

      // Generate unique encrypted tokens for each member
      const tokenOps = members.map(async (member) => {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = await bcrypt.hash(rawToken, 10);

        const approvalToken = await tx.approvalToken.create({
          data: {
            withdrawalRequestId: wr.id,
            memberId: member.userId,
            tokenHash,
            expiresAt,
          },
        });

        return {
          memberId: member.userId,
          memberEmail: member.user.email,
          memberPhone: member.user.phone,
          rawToken,
          tokenId: approvalToken.id,
        };
      });

      const tokens = await Promise.all(tokenOps);
      return { request: wr, tokens };
    });

    await this.auditService.log({
      actorId: requesterId,
      action: 'CREATE',
      entityType: 'WithdrawalRequest',
      entityId: request.request.id,
      newValues: { amount: dto.amount, purpose: dto.purpose },
    });

    // Emit event to notify each member with their unique token
    this.eventEmitter.emit('withdrawal.request_created', {
      request: request.request,
      memberTokens: request.tokens,
    });

    return {
      request: request.request,
      message: `Withdrawal request created. ${members.length} member(s) have been notified for approval.`,
    };
  }

  // ── Member Token Approval ─────────────────────────────────────
  async processApproval(
    tokenId: string,
    rawToken: string,
    decision: 'APPROVED' | 'REJECTED',
    reason: string | undefined,
    memberId: string,
    ipAddress: string,
    deviceId: string,
  ) {
    const token = await this.prisma.approvalToken.findUnique({
      where: { id: tokenId },
      include: { withdrawalRequest: true, member: true },
    });

    if (!token) throw new NotFoundException('Approval token not found');
    if (token.memberId !== memberId) throw new ForbiddenException('This token does not belong to you');
    if (token.isUsed) throw new BadRequestException('This approval token has already been used');
    if (token.expiresAt < new Date()) {
      throw new BadRequestException('This approval token has expired');
    }

    const request = token.withdrawalRequest;
    if (request.status !== WithdrawalStatus.PENDING_APPROVAL) {
      throw new BadRequestException('This withdrawal request is no longer pending');
    }

    // Verify token
    const isValid = await bcrypt.compare(rawToken, token.tokenHash);
    if (!isValid) {
      await this.auditService.log({
        actorId: memberId,
        action: 'REJECT',
        entityType: 'ApprovalToken',
        entityId: tokenId,
        metadata: { reason: 'INVALID_TOKEN', ipAddress },
      });
      throw new BadRequestException('Invalid token');
    }

    // If rejection exists, auto-reject the whole request
    const updatedToken = await this.prisma.$transaction(async (tx) => {
      const t = await tx.approvalToken.update({
        where: { id: tokenId },
        data: {
          isUsed: true,
          decision,
          decisionReason: reason,
          decidedAt: new Date(),
          ipAddress,
          deviceId,
        },
      });

      // Count current approvals/rejections
      const [approvedCount, rejectedCount] = await Promise.all([
        tx.approvalToken.count({
          where: { withdrawalRequestId: request.id, decision: 'APPROVED' },
        }),
        tx.approvalToken.count({
          where: { withdrawalRequestId: request.id, decision: 'REJECTED' },
        }),
      ]);

      const newApprovedCount = approvedCount + (decision === 'APPROVED' ? 1 : 0);
      const newRejectedCount = rejectedCount + (decision === 'REJECTED' ? 1 : 0);

      await tx.withdrawalRequest.update({
        where: { id: request.id },
        data: {
          approvedCount: newApprovedCount,
          rejectedCount: newRejectedCount,
        },
      });

      // If any rejection → reject entire request
      if (newRejectedCount > 0) {
        await tx.withdrawalRequest.update({
          where: { id: request.id },
          data: { status: WithdrawalStatus.REJECTED },
        });

        // Unlock wallet balance
        await tx.wallet.update({
          where: { id: request.walletId },
          data: { lockedBalance: { decrement: request.amount } },
        });
      }

      // If ALL members approved → mark fully approved
      if (newApprovedCount === request.totalMembers) {
        await tx.withdrawalRequest.update({
          where: { id: request.id },
          data: { status: WithdrawalStatus.APPROVED },
        });

        // Trigger officer notification for final disbursement
        this.eventEmitter.emit('withdrawal.fully_approved', {
          requestId: request.id,
          walletId: request.walletId,
        });
      }

      return t;
    });

    await this.auditService.log({
      actorId: memberId,
      action: decision === 'APPROVED' ? 'APPROVE' : 'REJECT',
      entityType: 'WithdrawalRequest',
      entityId: request.id,
      metadata: { tokenId, decision, reason },
    });

    return { message: `Your ${decision.toLowerCase()} decision has been recorded.` };
  }

  // ── Officer Disburse ──────────────────────────────────────────
  async disburse(requestId: string, officerId: string) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: requestId },
      include: { wallet: true },
    });

    if (!request) throw new NotFoundException('Withdrawal request not found');

    if (request.status !== WithdrawalStatus.APPROVED) {
      throw new BadRequestException('Withdrawal request is not fully approved');
    }

    // Final safety checks
    if (request.rejectedCount > 0) {
      throw new BadRequestException('Cannot disburse — there are rejections');
    }

    if (request.approvedCount < request.totalMembers) {
      throw new BadRequestException(
        `Cannot disburse — only ${request.approvedCount}/${request.totalMembers} members approved`,
      );
    }

    // Check fraud risk
    if (Number(request.fraudRiskScore) > 70) {
      await this.prisma.withdrawalRequest.update({
        where: { id: requestId },
        data: { status: WithdrawalStatus.FLAGGED, flagReason: 'High fraud risk score' },
      });
      this.eventEmitter.emit('fraud.withdrawal_flagged', { requestId });
      throw new BadRequestException('Withdrawal flagged due to high fraud risk. Refer to Fraud team.');
    }

    const reference = `WDR-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    await this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findUnique({ where: { id: request.walletId } });
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore - Number(request.amount);

      await tx.wallet.update({
        where: { id: request.walletId },
        data: {
          balance: { decrement: request.amount },
          lockedBalance: { decrement: request.amount },
        },
      });

      await tx.transaction.create({
        data: {
          walletId: request.walletId,
          type: 'WITHDRAWAL',
          status: 'COMPLETED',
          amount: request.amount,
          balanceBefore,
          balanceAfter,
          reference,
          description: request.purpose,
          initiatedById: officerId,
          completedAt: new Date(),
        },
      });

      await tx.withdrawalRequest.update({
        where: { id: requestId },
        data: {
          status: WithdrawalStatus.DISBURSED,
          disbursedAt: new Date(),
          disbursedById: officerId,
        },
      });
    });

    await this.auditService.log({
      actorId: officerId,
      action: 'DISBURSE',
      entityType: 'WithdrawalRequest',
      entityId: requestId,
      metadata: { amount: request.amount, reference },
    });

    this.eventEmitter.emit('withdrawal.disbursed', { requestId, reference });
    return { message: 'Withdrawal disbursed successfully', reference };
  }

  async findAll(pagination: any, filters: any = {}) {
    const { page = 1, limit = 20 } = pagination;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (filters.walletId) where.walletId = filters.walletId;
    if (filters.status) where.status = filters.status;

    const [data, total] = await Promise.all([
      this.prisma.withdrawalRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          requestedBy: { select: { id: true, firstName: true, lastName: true } },
          wallet: { include: { group: { select: { id: true, name: true } } } },
          approvalTokens: {
            select: { memberId: true, decision: true, decidedAt: true, isUsed: true },
          },
        },
      }),
      this.prisma.withdrawalRequest.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id },
      include: {
        requestedBy: { select: { id: true, firstName: true, lastName: true } },
        wallet: { include: { group: true } },
        milestone: true,
        approvalTokens: {
          select: {
            id: true,
            memberId: true,
            decision: true,
            decidedAt: true,
            isUsed: true,
            expiresAt: true,
            member: { select: { firstName: true, lastName: true } },
          },
        },
        documents: true,
      },
    });

    if (!request) throw new NotFoundException('Withdrawal request not found');
    return request;
  }
}
