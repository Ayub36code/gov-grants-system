import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FraudRiskLevel } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class FraudService {
  private readonly logger = new Logger(FraudService.name);

  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  // ── Check user for duplicate signals
  async checkUserDuplicates(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    const alerts: string[] = [];
    let riskScore = 0;

    // Duplicate phone
    const phoneMatch = await this.prisma.user.count({
      where: { phone: user.phone, id: { not: userId }, deletedAt: null },
    });
    if (phoneMatch > 0) { alerts.push('DUPLICATE_PHONE'); riskScore += 40; }

    // Duplicate national ID
    const idMatch = await this.prisma.user.count({
      where: { nationalId: user.nationalId, id: { not: userId }, deletedAt: null },
    });
    if (idMatch > 0) { alerts.push('DUPLICATE_NATIONAL_ID'); riskScore += 60; }

    for (const alertType of alerts) {
      await this.createAlert('USER', userId, alertType, this.scoreToLevel(riskScore),
        `Duplicate signal detected: ${alertType}`);
    }

    if (riskScore > 0) {
      await this.updateEntityRisk('user', userId, riskScore);
    }

    return { riskScore, alerts };
  }

  // ── Check withdrawal for suspicious patterns
  async checkWithdrawalPatterns(withdrawalId: string) {
    const wr = await this.prisma.withdrawalRequest.findUnique({
      where: { id: withdrawalId },
      include: { wallet: { include: { group: true, transactions: true } } },
    });
    if (!wr) return;

    let riskScore = 0;
    const alerts: string[] = [];

    // Round-number withdrawal
    if (Number(wr.amount) % 1000 === 0 && Number(wr.amount) > 10000) {
      riskScore += 10; alerts.push('ROUND_NUMBER_AMOUNT');
    }

    // Withdrawal right after disbursement (within 24h)
    const recentDisbursement = wr.wallet.transactions.find(t =>
      t.type === 'GRANT_DISBURSEMENT' &&
      new Date(t.createdAt) > new Date(Date.now() - 24 * 60 * 60 * 1000)
    );
    if (recentDisbursement) { riskScore += 20; alerts.push('RAPID_WITHDRAWAL_AFTER_DISBURSEMENT'); }

    // Full balance withdrawal
    const walletBalance = Number(wr.wallet.balance);
    if (Number(wr.amount) >= walletBalance * 0.95) {
      riskScore += 25; alerts.push('FULL_BALANCE_WITHDRAWAL');
    }

    // Multiple withdrawals in short period
    const recentWithdrawals = await this.prisma.withdrawalRequest.count({
      where: {
        walletId: wr.walletId,
        createdAt: { gt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        id: { not: withdrawalId },
      },
    });
    if (recentWithdrawals >= 2) { riskScore += 30; alerts.push('HIGH_FREQUENCY_WITHDRAWALS'); }

    for (const alertType of alerts) {
      await this.createAlert('WITHDRAWAL', withdrawalId, alertType, this.scoreToLevel(riskScore),
        `Withdrawal risk pattern: ${alertType}`);
    }

    if (riskScore > 0) {
      await this.prisma.withdrawalRequest.update({
        where: { id: withdrawalId },
        data: { fraudRiskScore: riskScore },
      });
    }

    if (riskScore >= 60) {
      this.eventEmitter.emit('fraud.withdrawal_flagged', { withdrawalId, riskScore, alerts });
    }

    return { riskScore, alerts };
  }

  // ── Get all fraud alerts
  async getAlerts(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 30 } = pagination;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (filters.isResolved !== undefined) where.isResolved = filters.isResolved === 'true';
    if (filters.riskLevel) where.riskLevel = filters.riskLevel;
    if (filters.entityType) where.entityType = filters.entityType;

    const [data, total] = await Promise.all([
      this.prisma.fraudAlert.findMany({
        where, skip, take: limit,
        orderBy: [{ riskLevel: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.fraudAlert.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async resolveAlert(alertId: string, resolution: string, actorId: string) {
    const updated = await this.prisma.fraudAlert.update({
      where: { id: alertId },
      data: { isResolved: true, resolvedAt: new Date(), resolvedById: actorId, resolution },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'FraudAlert', entityId: alertId,
      newValues: { isResolved: true, resolution },
    });

    return updated;
  }

  // ── Scheduled: Run fraud scan every 6 hours
  @Cron('0 */6 * * *')
  async scheduledFraudScan() {
    this.logger.log('Running scheduled fraud detection scan...');

    // Scan recent withdrawals
    const recentWithdrawals = await this.prisma.withdrawalRequest.findMany({
      where: {
        status: { in: ['PENDING_APPROVAL', 'APPROVED'] },
        fraudRiskScore: { lt: 1 },
      },
      take: 100,
    });

    for (const wr of recentWithdrawals) {
      await this.checkWithdrawalPatterns(wr.id);
    }

    this.logger.log(`Fraud scan complete — checked ${recentWithdrawals.length} withdrawals`);
  }

  private async createAlert(
    entityType: string, entityId: string, alertType: string,
    riskLevel: FraudRiskLevel, description: string, metadata?: any,
  ) {
    const existing = await this.prisma.fraudAlert.findFirst({
      where: { entityType, entityId, alertType, isResolved: false },
    });
    if (existing) return existing;

    const alert = await this.prisma.fraudAlert.create({
      data: { entityType, entityId, alertType, riskLevel, description, metadata },
    });

    this.eventEmitter.emit('fraud.alert_created', { alert });
    return alert;
  }

  private async updateEntityRisk(type: 'user' | 'group', id: string, score: number) {
    const level = this.scoreToLevel(score);
    if (type === 'user') {
      await this.prisma.user.update({ where: { id }, data: { fraudRiskScore: score, fraudRiskLevel: level } });
    } else {
      await this.prisma.group.update({ where: { id }, data: { fraudRiskScore: score, fraudRiskLevel: level } });
    }
  }

  private scoreToLevel(score: number): FraudRiskLevel {
    if (score >= 80) return FraudRiskLevel.CRITICAL;
    if (score >= 60) return FraudRiskLevel.HIGH;
    if (score >= 30) return FraudRiskLevel.MEDIUM;
    return FraudRiskLevel.LOW;
  }
}
