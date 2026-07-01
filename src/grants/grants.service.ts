import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { GrantStatus } from '@prisma/client';
import { CreateGrantDto } from './dto/create-grant.dto';
import { UpdateGrantDto } from './dto/update-grant.dto';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class GrantsService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async create(dto: CreateGrantDto, actorId: string) {
    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, isActive: true, deletedAt: null },
    });
    if (!category) throw new BadRequestException('Invalid or inactive category');

    const grant = await this.prisma.grant.create({
      data: {
        title: dto.title,
        description: dto.description,
        categoryId: dto.categoryId,
        fundingAmount: dto.fundingAmount,
        minRequestAmount: dto.minRequestAmount,
        maxRequestAmount: dto.maxRequestAmount,
        currency: dto.currency ?? 'UGX',
        eligibilityRules: dto.eligibilityRules,
        applicationDeadline: new Date(dto.applicationDeadline),
        projectStartDate: dto.projectStartDate ? new Date(dto.projectStartDate) : null,
        projectEndDate: dto.projectEndDate ? new Date(dto.projectEndDate) : null,
        milestoneTemplate: dto.milestoneTemplate ?? null,
        requiredDocuments: dto.requiredDocuments ?? null,
        createdById: actorId,
      },
      include: { category: true },
    });

    await this.auditService.log({
      actorId,
      action: 'CREATE',
      entityType: 'Grant',
      entityId: grant.id,
      newValues: { title: grant.title, fundingAmount: grant.fundingAmount },
    });

    this.eventEmitter.emit('grant.created', { grant });
    return grant;
  }

  async findAll(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 20, search } = pagination;
    const skip = (page - 1) * limit;
    const where: any = { deletedAt: null };

    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.status) where.status = filters.status;
    if (search) where.title = { contains: search, mode: 'insensitive' };

    const [data, total] = await Promise.all([
      this.prisma.grant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          category: { select: { id: true, name: true } },
          _count: { select: { applications: true } },
        },
      }),
      this.prisma.grant.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const grant = await this.prisma.grant.findFirst({
      where: { id, deletedAt: null },
      include: {
        category: true,
        _count: { select: { applications: true } },
      },
    });
    if (!grant) throw new NotFoundException('Grant not found');
    return grant;
  }

  async update(id: string, dto: UpdateGrantDto, actorId: string) {
    const grant = await this.findOne(id);
    if (grant.status === GrantStatus.COMPLETED || grant.status === GrantStatus.CANCELLED) {
      throw new BadRequestException('Cannot update a completed or cancelled grant');
    }

    const updated = await this.prisma.grant.update({
      where: { id },
      data: { ...dto } as any,
      include: { category: true },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Grant', entityId: id,
      oldValues: grant, newValues: updated,
    });

    return updated;
  }

  async publish(id: string, actorId: string) {
    const grant = await this.findOne(id);
    if (grant.status !== GrantStatus.DRAFT) {
      throw new BadRequestException('Only draft grants can be published');
    }

    const updated = await this.prisma.grant.update({
      where: { id },
      data: { status: GrantStatus.OPEN, publishedAt: new Date(), publishedById: actorId },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Grant', entityId: id,
      newValues: { status: GrantStatus.OPEN },
    });

    this.eventEmitter.emit('grant.published', { grant: updated });
    return updated;
  }

  async close(id: string, actorId: string) {
    await this.findOne(id);
    const updated = await this.prisma.grant.update({
      where: { id },
      data: { status: GrantStatus.CLOSED },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Grant', entityId: id,
      newValues: { status: GrantStatus.CLOSED },
    });

    return updated;
  }

  async getStats(id: string) {
    const grant = await this.findOne(id);
    const stats = await this.prisma.application.groupBy({
      by: ['status'],
      where: { grantId: id },
      _count: true,
      _sum: { requestedAmount: true },
    });

    return {
      grant,
      applicationStats: stats,
      totalDisbursed: grant.totalDisbursed,
      totalAllocated: grant.totalAllocated,
      remainingBudget: Number(grant.fundingAmount) - Number(grant.totalAllocated),
    };
  }
}
