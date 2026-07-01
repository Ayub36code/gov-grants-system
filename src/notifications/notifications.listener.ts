import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationsService } from './notifications.service';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationChannel } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class NotificationsListener {
  private readonly logger = new Logger(NotificationsListener.name);

  constructor(
    private notifService: NotificationsService,
    private gateway: NotificationsGateway,
    private prisma: PrismaService,
  ) {}

  // ── Withdrawal Request Created → notify each member
  @OnEvent('withdrawal.request_created')
  async onWithdrawalCreated(payload: { request: any; memberTokens: any[] }) {
    const { request, memberTokens } = payload;

    for (const mt of memberTokens) {
      await this.notifService.send({
        userId: mt.memberId,
        title: 'Withdrawal Approval Required',
        body: `A withdrawal request for UGX ${request.amount.toLocaleString()} requires your approval. Your unique token: ${mt.rawToken}. This token expires in 72 hours.`,
        channel: NotificationChannel.EMAIL,
        metadata: { requestId: request.id, tokenId: mt.tokenId },
      });

      await this.notifService.send({
        userId: mt.memberId,
        title: 'Withdrawal Approval Required',
        body: `Withdrawal of UGX ${Number(request.amount).toLocaleString()} pending your approval. Token: ${mt.rawToken}. Visit the portal to approve/reject.`,
        channel: NotificationChannel.SMS,
      });

      this.gateway.sendToUser(mt.memberId, 'notification', {
        type: 'WITHDRAWAL_APPROVAL_REQUIRED',
        title: 'Withdrawal Approval Required',
        requestId: request.id,
      });
    }
  }

  // ── Withdrawal fully approved → notify financial officers ─────
  @OnEvent('withdrawal.fully_approved')
  async onWithdrawalApproved(payload: { requestId: string }) {
    const officers = await this.prisma.user.findMany({
      where: { role: { in: ['FINANCIAL_OFFICER', 'GOVERNMENT_ADMIN'] }, status: 'ACTIVE' },
    });

    for (const officer of officers) {
      await this.notifService.send({
        userId: officer.id,
        title: 'Withdrawal Fully Approved — Action Required',
        body: `Withdrawal request ${payload.requestId} has been approved by all members and is ready for disbursement.`,
        channel: NotificationChannel.EMAIL,
        metadata: { requestId: payload.requestId },
      });

      this.gateway.sendToRole('FINANCIAL_OFFICER', 'notification', {
        type: 'WITHDRAWAL_READY_FOR_DISBURSE',
        requestId: payload.requestId,
      });
    }
  }

  // ── Withdrawal disbursed → notify group leader ────────────────
  @OnEvent('withdrawal.disbursed')
  async onWithdrawalDisbursed(payload: { requestId: string; reference: string }) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: payload.requestId },
      include: { wallet: { include: { group: { select: { leaderId: true } } } } },
    });

    if (!request) return;

    await this.notifService.send({
      userId: request.wallet.group.leaderId,
      title: 'Withdrawal Disbursed',
      body: `Your withdrawal of UGX ${Number(request.amount).toLocaleString()} has been disbursed. Reference: ${payload.reference}`,
      channel: NotificationChannel.EMAIL,
    });

    this.gateway.sendToUser(request.wallet.group.leaderId, 'notification', {
      type: 'WITHDRAWAL_DISBURSED',
      reference: payload.reference,
      amount: request.amount,
    });
  }

  // ── Group verified ─────────────────────────────────────────────
  @OnEvent('group.verified')
  async onGroupVerified(payload: { group: any }) {
    await this.notifService.send({
      userId: payload.group.leaderId,
      title: 'Group Verified',
      body: `Your group "${payload.group.name}" has been verified and is now eligible to apply for grants.`,
      channel: NotificationChannel.EMAIL,
    });
  }

  // ── Grant Application Approved ─────────────────────────────────
  @OnEvent('application.approved')
  async onApplicationApproved(payload: { application: any; leaderId: string }) {
    await this.notifService.send({
      userId: payload.leaderId,
      title: 'Grant Application Approved!',
      body: `Congratulations! Your grant application has been approved. Funds will be disbursed per the milestone schedule.`,
      channel: NotificationChannel.EMAIL,
    });

    this.gateway.sendToUser(payload.leaderId, 'notification', {
      type: 'APPLICATION_APPROVED',
      applicationId: payload.application.id,
    });
  }

  // ── Fraud Alert
  @OnEvent('fraud.*')
  async onFraudAlert(payload: any) {
    const admins = await this.prisma.user.findMany({
      where: { role: { in: ['SUPER_ADMIN', 'GOVERNMENT_ADMIN', 'AUDITOR'] }, status: 'ACTIVE' },
    });

    for (const admin of admins) {
      this.gateway.sendToUser(admin.id, 'fraud_alert', {
        type: 'FRAUD_ALERT',
        ...payload,
      });
    }

    this.logger.warn(`Fraud alert triggered: ${JSON.stringify(payload)}`);
  }

  // ── Project milestone updated ──────────────────────────────────
  @OnEvent('milestone.updated')
  async onMilestoneUpdated(payload: { milestoneId: string; projectId: string; leaderId: string }) {
    this.gateway.sendToRole('DISTRICT_OFFICER', 'notification', {
      type: 'MILESTONE_UPDATED',
      ...payload,
    });
  }
}
