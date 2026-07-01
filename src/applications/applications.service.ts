import {
  Injectable, NotFoundException, BadRequestException,
  ConflictException, ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApplicationStatus, GrantStatus } from '@prisma/client';
import { CreateApplicationDto } from './dto/create-application.dto';
import { ReviewApplicationDto } from './dto/review-application.dto';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async create(dto: CreateApplicationDto, applicantId: string) {
    // Validate grant is open
    const grant = await this.prisma.grant.findFirst({
      where: { id: dto.grantId, status: GrantStatus.OPEN, deletedAt: null },
    });
    if (!grant) throw new BadRequestException('Grant is not open for applications');

    // Check deadline
    if (new Date() > grant.applicationDeadline) {
      throw new BadRequestException('Application deadline has passed');
    }

    // Check amount range
    if (dto.requestedAmount < Number(grant.minRequestAmount) ||
        dto.requestedAmount > Number(grant.maxRequestAmount)) {
      throw new BadRequestException(
        `Requested amount must be between ${grant.minRequestAmount} and ${grant.maxRequestAmount} ${grant.currency}`,
      );
    }

    // Validate group membership
    const membership = await this.prisma.groupMember.findFirst({
      where: { userId: applicantId, groupId: dto.groupId, isActive: true },
    });
    if (!membership) throw new ForbiddenException('You are not a member of this group');

    // Check group is verified
    const group = await this.prisma.group.findUnique({ where: { id: dto.groupId } });
    if (!group || group.status !== 'VERIFIED') {
      throw new BadRequestException('Group must be verified to apply for grants');
    }

    // One application per group per grant
    const existing = await this.prisma.application.findUnique({
      where: { grantId_groupId: { grantId: dto.grantId, groupId: dto.groupId } },
    });
    if (existing) throw new ConflictException('Your group has already applied for this grant');

    const application = await this.prisma.application.create({
      data: {
        grantId: dto.grantId,
        groupId: dto.groupId,
        applicantId,
        proposalTitle: dto.proposalTitle,
        proposalSummary: dto.proposalSummary,
        budgetBreakdown: dto.budgetBreakdown,
        requestedAmount: dto.requestedAmount,
        status: ApplicationStatus.DRAFT,
      },
      include: {
        grant: { select: { id: true, title: true } },
        group: { select: { id: true, name: true } },
      },
    });

    await this.auditService.log({
      actorId: applicantId, action: 'CREATE',
      entityType: 'Application', entityId: application.id,
      newValues: { grantId: dto.grantId, groupId: dto.groupId },
    });

    return application;
  }

  async submit(id: string, userId: string) {
    const app = await this.findOne(id);
    if (app.applicantId !== userId && app.group.leaderId !== userId) {
      throw new ForbiddenException('Only the applicant or group leader can submit');
    }
    if (app.status !== ApplicationStatus.DRAFT) {
      throw new BadRequestException('Only draft applications can be submitted');
    }

    const updated = await this.prisma.application.update({
      where: { id },
      data: { status: ApplicationStatus.SUBMITTED, submittedAt: new Date() },
    });

    await this.auditService.log({
      actorId: userId, action: 'UPDATE',
      entityType: 'Application', entityId: id,
      newValues: { status: ApplicationStatus.SUBMITTED },
    });

    this.eventEmitter.emit('application.submitted', { application: updated });
    return updated;
  }

  async review(id: string, dto: ReviewApplicationDto, reviewerId: string) {
    const app = await this.findOne(id);
    if (app.status !== ApplicationStatus.SUBMITTED && app.status !== ApplicationStatus.UNDER_REVIEW) {
      throw new BadRequestException('Application is not available for review');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.applicationReview.create({
        data: {
          applicationId: id,
          reviewerId,
          score: dto.score,
          comment: dto.comment,
          decision: dto.decision,
        },
      });

      await tx.application.update({
        where: { id },
        data: { status: ApplicationStatus.UNDER_REVIEW, score: dto.score },
      });
    });

    await this.auditService.log({
      actorId: reviewerId, action: dto.decision === 'APPROVED' ? 'APPROVE' : 'REJECT',
      entityType: 'Application', entityId: id,
      newValues: { score: dto.score, decision: dto.decision },
    });

    return { message: 'Review submitted' };
  }

  async approve(id: string, actorId: string) {
    const app = await this.findOne(id);
    if (app.status === ApplicationStatus.APPROVED) {
      throw new BadRequestException('Already approved');
    }

    // Create wallet + project in one transaction
    await this.prisma.$transaction(async (tx) => {
      await tx.application.update({
        where: { id },
        data: { status: ApplicationStatus.APPROVED },
      });

      // Create group wallet for this grant
      const wallet = await tx.wallet.create({
        data: {
          groupId: app.groupId,
          applicationId: id,
          balance: 0,
          currency: 'UGX',
        },
      });

      // Auto-create project
      await tx.project.create({
        data: {
          applicationId: id,
          title: app.proposalTitle,
          description: app.proposalSummary,
          district: app.group.district,
          budgetTotal: app.requestedAmount,
        },
      });

      // Update grant totals
      await tx.grant.update({
        where: { id: app.grantId },
        data: { totalAllocated: { increment: app.requestedAmount } },
      });
    });

    await this.auditService.log({
      actorId, action: 'APPROVE',
      entityType: 'Application', entityId: id,
    });

    this.eventEmitter.emit('application.approved', {
      application: app,
      leaderId: app.group.leaderId,
    });

    return { message: 'Application approved. Wallet and project created.' };
  }

  async reject(id: string, reason: string, actorId: string) {
    await this.findOne(id);
    const updated = await this.prisma.application.update({
      where: { id },
      data: { status: ApplicationStatus.REJECTED, rejectionReason: reason },
    });

    await this.auditService.log({
      actorId, action: 'REJECT',
      entityType: 'Application', entityId: id,
      newValues: { reason },
    });

    this.eventEmitter.emit('application.rejected', { application: updated });
    return updated;
  }

  async findAll(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 20 } = pagination;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (filters.grantId) where.grantId = filters.grantId;
    if (filters.groupId) where.groupId = filters.groupId;
    if (filters.status) where.status = filters.status;

    const [data, total] = await Promise.all([
      this.prisma.application.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
        include: {
          grant: { select: { id: true, title: true } },
          group: { select: { id: true, name: true, district: true } },
          _count: { select: { reviews: true, documents: true } },
        },
      }),
      this.prisma.application.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const app = await this.prisma.application.findUnique({
      where: { id },
      include: {
        grant: true,
        group: {
          include: {
            leader: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        applicant: { select: { id: true, firstName: true, lastName: true, email: true } },
        documents: true,
        reviews: {
          include: { reviewer: { select: { id: true, firstName: true, lastName: true, role: true } } },
        },
        project: true,
        wallet: true,
      },
    });
    if (!app) throw new NotFoundException('Application not found');
    return app;
  }
}
