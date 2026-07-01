import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class FinanceService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  // ── Disburse grant funds into wallet
  async disburseToWallet(walletId: string, amount: number, actorId: string, description?: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) throw new NotFoundException('Wallet not found');
    if (!wallet.isActive) throw new BadRequestException('Wallet is inactive');

    const reference = this.generateReference('DIS');
    const prn = this.generatePRN();
    const balanceBefore = Number(wallet.balance);
    const balanceAfter = balanceBefore + amount;

    const result = await this.prisma.$transaction(async (tx) => {
      const txRecord = await tx.transaction.create({
        data: {
          walletId,
          type: 'GRANT_DISBURSEMENT',
          status: 'COMPLETED',
          amount,
          balanceBefore,
          balanceAfter,
          reference,
          prnNumber: prn,
          description: description ?? 'Grant disbursement',
          initiatedById: actorId,
          completedAt: new Date(),
        },
      });

      await tx.prnRecord.create({
        data: {
          transactionId: txRecord.id,
          prnNumber: prn,
          amount,
          isUsed: true,
          usedAt: new Date(),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      await tx.wallet.update({
        where: { id: walletId },
        data: { balance: { increment: amount } },
      });

      // Update grant totals
      await tx.grant.updateMany({
        where: {
          applications: { some: { wallet: { id: walletId } } },
        },
        data: { totalDisbursed: { increment: amount } },
      });

      return txRecord;
    });

    await this.auditService.log({
      actorId, action: 'DISBURSE', entityType: 'Wallet', entityId: walletId,
      newValues: { amount, reference, prn },
    });

    this.eventEmitter.emit('finance.disbursement', { walletId, amount, reference });
    return { transaction: result, reference, prn };
  }

  async getWallet(walletId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      include: {
        group: { select: { id: true, name: true, district: true } },
        application: {
          include: { grant: { select: { id: true, title: true } } },
        },
      },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
  }

  async getWalletByGroup(groupId: string) {
    return this.prisma.wallet.findMany({
      where: { groupId },
      include: {
        application: { include: { grant: { select: { id: true, title: true } } } },
      },
    });
  }

  async getTransactions(walletId: string, pagination: PaginationDto) {
    const { page = 1, limit = 30 } = pagination;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { walletId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { prnRecord: true },
      }),
      this.prisma.transaction.count({ where: { walletId } }),
    ]);

    const wallet = await this.prisma.wallet.findUnique({ where: { id: walletId } });

    return {
      wallet: { balance: wallet?.balance, lockedBalance: wallet?.lockedBalance },
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getBudgetAnalysis(applicationId: string) {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        wallet: { include: { transactions: true } },
        project: { include: { milestones: true } },
      },
    });
    if (!application) throw new NotFoundException('Application not found');

    const totalDisbursed = application.wallet?.transactions
      .filter(t => t.type === 'GRANT_DISBURSEMENT' && t.status === 'COMPLETED')
      .reduce((sum, t) => sum + Number(t.amount), 0) ?? 0;

    const totalWithdrawn = application.wallet?.transactions
      .filter(t => t.type === 'WITHDRAWAL' && t.status === 'COMPLETED')
      .reduce((sum, t) => sum + Number(t.amount), 0) ?? 0;

    const milestoneAnalysis = application.project?.milestones.map(m => ({
      id: m.id,
      title: m.title,
      budgetAllocated: m.budgetAllocated,
      budgetUsed: m.budgetUsed,
      variance: Number(m.budgetAllocated) - Number(m.budgetUsed),
      completionPct: m.completionPct,
    })) ?? [];

    return {
      applicationId,
      requestedAmount: application.requestedAmount,
      totalDisbursed,
      totalWithdrawn,
      remainingBalance: Number(application.wallet?.balance ?? 0),
      budgetUtilization: totalDisbursed > 0 ? (totalWithdrawn / totalDisbursed) * 100 : 0,
      milestoneAnalysis,
    };
  }

  async reconcile(walletId: string, actorId: string) {
    const wallet = await this.prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) throw new NotFoundException('Wallet not found');

    const txSummary = await this.prisma.transaction.groupBy({
      by: ['type'],
      where: { walletId, status: 'COMPLETED' },
      _sum: { amount: true },
    });

    const credits = txSummary
      .filter(t => ['GRANT_DISBURSEMENT', 'REFUND'].includes(t.type))
      .reduce((sum, t) => sum + Number(t._sum.amount ?? 0), 0);

    const debits = txSummary
      .filter(t => ['WITHDRAWAL', 'PENALTY'].includes(t.type))
      .reduce((sum, t) => sum + Number(t._sum.amount ?? 0), 0);

    const expectedBalance = credits - debits;
    const actualBalance = Number(wallet.balance);
    const isReconciled = Math.abs(expectedBalance - actualBalance) < 0.01;

    await this.auditService.log({
      actorId, action: 'READ', entityType: 'Wallet', entityId: walletId,
      metadata: { reconciliation: { credits, debits, expectedBalance, actualBalance, isReconciled } },
    });

    return { walletId, credits, debits, expectedBalance, actualBalance, isReconciled, discrepancy: expectedBalance - actualBalance };
  }

  private generateReference(prefix: string) {
    return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  private generatePRN() {
    const timestamp = Date.now().toString().slice(-8);
    const random = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `PRN${timestamp}${random}`;
  }
}
