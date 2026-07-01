import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import slugify from 'slugify';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { PaginationDto } from '../common/dto/pagination.dto';
import { UserRole, GroupStatus } from '@prisma/client';

@Injectable()
export class GroupsService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async create(dto: CreateGroupDto, actorId: string) {
    // Check category exists and is active
    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, isActive: true, deletedAt: null },
    });
    if (!category) throw new BadRequestException('Invalid or inactive category');

    // Unique name within category
    const existing = await this.prisma.group.findFirst({
      where: { name: dto.name, categoryId: dto.categoryId, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException(
        `Group "${dto.name}" already exists in this category`,
      );
    }

    // Check leader doesn't already lead another group
    const existingLeader = await this.prisma.group.findFirst({
      where: { leaderId: dto.leaderId, deletedAt: null },
    });
    if (existingLeader) {
      throw new ConflictException('This user already leads another group');
    }

    // Check leader not in another group
    const leaderMembership = await this.prisma.groupMember.findUnique({
      where: { userId: dto.leaderId },
    });
    if (leaderMembership && leaderMembership.isActive) {
      throw new ConflictException(
        'Group leader is already a member of another group',
      );
    }

    const slug = slugify(`${dto.name}-${dto.district}`, {
      lower: true,
      strict: true,
    });

    const group = await this.prisma.$transaction(async (tx) => {
      const newGroup = await tx.group.create({
        data: {
          name: dto.name,
          slug,
          description: dto.description,
          categoryId: dto.categoryId,
          leaderId: dto.leaderId,
          district: dto.district,
          subCounty: dto.subCounty,
          village: dto.village,
          geoLat: dto.geoLat,
          geoLng: dto.geoLng,
          registrationNumber: dto.registrationNumber,
          registrationDocument: dto.registrationDocument,
        },
        include: { category: true, leader: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });

      // Auto-add leader as member
      await tx.groupMember.create({
        data: {
          groupId: newGroup.id,
          userId: dto.leaderId,
          addedById: actorId,
        },
      });

      await tx.groupMemberHistory.create({
        data: {
          groupId: newGroup.id,
          userId: dto.leaderId,
          action: 'JOINED',
          reason: 'Group leader',
          actorId,
        },
      });

      return newGroup;
    });

    await this.auditService.log({
      actorId,
      action: 'CREATE',
      entityType: 'Group',
      entityId: group.id,
      newValues: { name: group.name, categoryId: group.categoryId },
    });

    this.eventEmitter.emit('group.created', { group });
    return group;
  }

  async findAll(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 20, search } = pagination;
    const skip = (page - 1) * limit;

    const where: any = { deletedAt: null };

    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.district) where.district = { contains: filters.district, mode: 'insensitive' };
    if (filters.status) where.status = filters.status;

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { registrationNumber: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.group.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ financialScore: 'desc' }, { name: 'asc' }],
        include: {
          category: { select: { id: true, name: true } },
          leader: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { members: true, applications: true } },
        },
      }),
      this.prisma.group.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string) {
    const group = await this.prisma.group.findFirst({
      where: { id, deletedAt: null },
      include: {
        category: true,
        leader: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        members: {
          where: { isActive: true },
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          },
        },
        _count: { select: { applications: true } },
      },
    });

    if (!group) throw new NotFoundException('Group not found');
    return group;
  }

  async update(id: string, dto: UpdateGroupDto, actorId: string) {
    const group = await this.findOne(id);

    if (dto.name && dto.name !== group.name) {
      const conflict = await this.prisma.group.findFirst({
        where: {
          name: dto.name,
          categoryId: group.categoryId,
          id: { not: id },
          deletedAt: null,
        },
      });
      if (conflict) throw new ConflictException('Group name already taken in this category');
    }

    const updated = await this.prisma.group.update({
      where: { id },
      data: dto,
      include: { category: true, leader: { select: { id: true, firstName: true, lastName: true } } },
    });

    await this.auditService.log({
      actorId,
      action: 'UPDATE',
      entityType: 'Group',
      entityId: id,
      oldValues: group,
      newValues: updated,
    });

    return updated;
  }

  async verify(id: string, actorId: string) {
    const group = await this.findOne(id);

    if (group.status !== GroupStatus.PENDING_VERIFICATION) {
      throw new BadRequestException('Group is not pending verification');
    }

    const updated = await this.prisma.group.update({
      where: { id },
      data: {
        status: GroupStatus.VERIFIED,
        verifiedAt: new Date(),
        verifiedById: actorId,
      },
    });

    await this.auditService.log({
      actorId,
      action: 'APPROVE',
      entityType: 'Group',
      entityId: id,
    });

    this.eventEmitter.emit('group.verified', { group: updated });
    return updated;
  }

  async addMember(groupId: string, dto: AddMemberDto, actorId: string) {
    const group = await this.findOne(groupId);

    if (group.status !== GroupStatus.VERIFIED) {
      throw new BadRequestException('Group must be verified to add members');
    }

    // One user, one group rule
    const existing = await this.prisma.groupMember.findUnique({
      where: { userId: dto.userId },
    });

    if (existing && existing.isActive) {
      throw new ConflictException('User is already a member of a group');
    }

    if (existing && !existing.isActive) {
      // Re-activate
      const updated = await this.prisma.groupMember.update({
        where: { userId: dto.userId },
        data: { groupId, isActive: true, joinedAt: new Date(), leftAt: null },
      });

      await this.prisma.groupMemberHistory.create({
        data: { groupId, userId: dto.userId, action: 'REINSTATED', actorId },
      });

      this.eventEmitter.emit('group.member_added', { groupId, userId: dto.userId });
      return updated;
    }

    const member = await this.prisma.groupMember.create({
      data: { groupId, userId: dto.userId, addedById: actorId, notes: dto.notes },
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    });

    await this.prisma.groupMemberHistory.create({
      data: { groupId, userId: dto.userId, action: 'JOINED', actorId },
    });

    await this.auditService.log({
      actorId,
      action: 'UPDATE',
      entityType: 'Group',
      entityId: groupId,
      metadata: { action: 'ADD_MEMBER', memberId: dto.userId },
    });

    this.eventEmitter.emit('group.member_added', { groupId, userId: dto.userId });
    return member;
  }

  async removeMember(groupId: string, userId: string, reason: string, actorId: string) {
    const group = await this.findOne(groupId);

    if (group.leaderId === userId) {
      throw new BadRequestException('Cannot remove the group leader');
    }

    const member = await this.prisma.groupMember.findFirst({
      where: { groupId, userId, isActive: true },
    });

    if (!member) throw new NotFoundException('Member not found in this group');

    await this.prisma.groupMember.update({
      where: { id: member.id },
      data: { isActive: false, leftAt: new Date() },
    });

    await this.prisma.groupMemberHistory.create({
      data: { groupId, userId, action: 'REMOVED', reason, actorId },
    });

    this.eventEmitter.emit('group.member_removed', { groupId, userId });
    return { message: 'Member removed successfully' };
  }

  async suspend(id: string, reason: string, actorId: string) {
    await this.findOne(id);
    const updated = await this.prisma.group.update({
      where: { id },
      data: { status: GroupStatus.SUSPENDED },
    });

    await this.auditService.log({
      actorId,
      action: 'FLAG',
      entityType: 'Group',
      entityId: id,
      metadata: { reason },
    });

    this.eventEmitter.emit('group.suspended', { groupId: id, reason });
    return updated;
  }

  async blacklist(id: string, reason: string, evidence: any, actorId: string) {
    await this.findOne(id);

    await this.prisma.$transaction([
      this.prisma.group.update({
        where: { id },
        data: { status: GroupStatus.BLACKLISTED, fraudRiskLevel: 'CRITICAL' },
      }),
      this.prisma.groupBlacklist.upsert({
        where: { groupId: id },
        create: { groupId: id, reason, evidence, blacklistedById: actorId },
        update: { reason, evidence, liftedAt: null, liftedById: null },
      }),
    ]);

    await this.auditService.log({
      actorId,
      action: 'BLACKLIST',
      entityType: 'Group',
      entityId: id,
      metadata: { reason },
    });

    this.eventEmitter.emit('group.blacklisted', { groupId: id, reason });
    return { message: 'Group blacklisted' };
  }

  async getPerformanceScores(groupId: string) {
    const group = await this.prisma.group.findUnique({
      where: { id: groupId },
      select: {
        financialScore: true,
        transparencyScore: true,
        participationScore: true,
        completionRate: true,
        grantEfficiencyScore: true,
        fraudRiskScore: true,
        fraudRiskLevel: true,
      },
    });

    if (!group) throw new NotFoundException('Group not found');
    return group;
  }
}
