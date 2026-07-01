import {
  Injectable, NotFoundException, BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ProjectStatus, MilestoneStatus } from '@prisma/client';
import { CreateMilestoneDto } from './dto/create-milestone.dto';
import { UpdateMilestoneDto } from './dto/update-milestone.dto';
import { AddEvidenceDto } from './dto/add-evidence.dto';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async findAll(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 20 } = pagination;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (filters.district) where.district = { contains: filters.district, mode: 'insensitive' };
    if (filters.status) where.status = filters.status;

    const [data, total] = await Promise.all([
      this.prisma.project.findMany({
        where, skip, take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          application: {
            include: {
              group: { select: { id: true, name: true, district: true } },
              grant: { select: { id: true, title: true } },
            },
          },
          _count: { select: { milestones: true, evidenceFiles: true } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        application: {
          include: {
            group: {
              include: { leader: { select: { id: true, firstName: true, lastName: true } } },
            },
            grant: true,
          },
        },
        milestones: { orderBy: { orderIndex: 'asc' } },
        evidenceFiles: { orderBy: { uploadedAt: 'desc' } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async addMilestone(projectId: string, dto: CreateMilestoneDto, actorId: string) {
    await this.findOne(projectId);

    const milestone = await this.prisma.milestone.create({
      data: {
        projectId,
        title: dto.title,
        description: dto.description,
        orderIndex: dto.orderIndex,
        budgetAllocated: dto.budgetAllocated,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        releaseOnComplete: dto.releaseOnComplete ?? false,
        releaseAmount: dto.releaseAmount ?? null,
      },
    });

    await this.auditService.log({
      actorId, action: 'CREATE', entityType: 'Milestone', entityId: milestone.id,
    });

    return milestone;
  }

  async updateMilestone(projectId: string, milestoneId: string, dto: UpdateMilestoneDto, actorId: string) {
    const milestone = await this.prisma.milestone.findFirst({
      where: { id: milestoneId, projectId },
    });
    if (!milestone) throw new NotFoundException('Milestone not found');

    const updated = await this.prisma.milestone.update({
      where: { id: milestoneId },
      data: { ...dto } as any,
    });

    // Recalculate project completion
    await this.recalculateProjectCompletion(projectId);

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Milestone', entityId: milestoneId,
      oldValues: milestone, newValues: updated,
    });

    this.eventEmitter.emit('milestone.updated', { milestoneId, projectId });
    return updated;
  }

  async completeMilestone(projectId: string, milestoneId: string, actorId: string) {
    const milestone = await this.prisma.milestone.findFirst({
      where: { id: milestoneId, projectId },
    });
    if (!milestone) throw new NotFoundException('Milestone not found');
    if (milestone.status === MilestoneStatus.COMPLETED) {
      throw new BadRequestException('Milestone already completed');
    }

    const updated = await this.prisma.milestone.update({
      where: { id: milestoneId },
      data: {
        status: MilestoneStatus.COMPLETED,
        completionPct: 100,
        completedAt: new Date(),
      },
    });

    await this.recalculateProjectCompletion(projectId);

    // Release funds if configured
    if (milestone.releaseOnComplete && milestone.releaseAmount) {
      this.eventEmitter.emit('milestone.funds_release', {
        projectId, milestoneId, releaseAmount: milestone.releaseAmount,
      });
    }

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Milestone', entityId: milestoneId,
      newValues: { status: MilestoneStatus.COMPLETED },
    });

    return updated;
  }

  async addEvidence(projectId: string, dto: AddEvidenceDto, actorId: string) {
    await this.findOne(projectId);

    const evidence = await this.prisma.evidenceFile.create({
      data: {
        projectId,
        milestoneId: dto.milestoneId ?? null,
        fileName: dto.fileName,
        fileUrl: dto.fileUrl,
        fileType: dto.fileType,
        fileSizeKb: dto.fileSizeKb,
        geoLat: dto.geoLat ?? null,
        geoLng: dto.geoLng ?? null,
        geoAddress: dto.geoAddress ?? null,
        capturedAt: dto.capturedAt ? new Date(dto.capturedAt) : null,
        description: dto.description ?? null,
        uploadedById: actorId,
      },
    });

    await this.auditService.log({
      actorId, action: 'CREATE', entityType: 'EvidenceFile', entityId: evidence.id,
      metadata: { projectId, fileType: dto.fileType },
    });

    return evidence;
  }

  async startProject(id: string, actorId: string) {
    const project = await this.findOne(id);
    if (project.status !== ProjectStatus.NOT_STARTED) {
      throw new BadRequestException('Project has already started');
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: { status: ProjectStatus.IN_PROGRESS, startDate: new Date() },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'Project', entityId: id,
      newValues: { status: ProjectStatus.IN_PROGRESS },
    });

    return updated;
  }

  async getInactiveProjects() {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days
    return this.prisma.project.findMany({
      where: {
        status: ProjectStatus.IN_PROGRESS,
        updatedAt: { lt: cutoff },
      },
      include: {
        application: {
          include: {
            group: { select: { id: true, name: true, district: true, leaderId: true } },
          },
        },
      },
    });
  }

  private async recalculateProjectCompletion(projectId: string) {
    const milestones = await this.prisma.milestone.findMany({
      where: { projectId },
      select: { completionPct: true },
    });

    if (milestones.length === 0) return;

    const avg = milestones.reduce((sum, m) => sum + m.completionPct, 0) / milestones.length;
    const allDone = milestones.every(m => m.completionPct === 100);

    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        completionPct: avg,
        status: allDone ? ProjectStatus.COMPLETED : ProjectStatus.IN_PROGRESS,
        endDate: allDone ? new Date() : null,
      },
    });
  }
}
