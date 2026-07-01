import {
  Injectable, NotFoundException, ConflictException, ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UserStatus, UserRole } from '@prisma/client';
import { PaginationDto } from '../common/dto/pagination.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async findAll(pagination: PaginationDto, filters: any = {}) {
    const { page = 1, limit = 20, search } = pagination;
    const skip = (page - 1) * limit;
    const where: any = { deletedAt: null };

    if (filters.role) where.role = filters.role;
    if (filters.status) where.status = filters.status;
    if (filters.district) where.district = { contains: filters.district, mode: 'insensitive' };
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { nationalId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where, skip, take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, nationalId: true, email: true, phone: true,
          firstName: true, lastName: true, role: true, status: true,
          district: true, fraudRiskLevel: true, createdAt: true,
          groupMemberships: { where: { isActive: true }, select: { groupId: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true, nationalId: true, email: true, phone: true,
        firstName: true, lastName: true, role: true, status: true,
        district: true, address: true, dateOfBirth: true, gender: true,
        profilePhoto: true, emailVerified: true, phoneVerified: true,
        twoFactorEnabled: true, fraudRiskScore: true, fraudRiskLevel: true,
        lastLoginAt: true, lastLoginIp: true, createdAt: true,
        groupMemberships: {
          include: { group: { select: { id: true, name: true, categoryId: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const user = await this.findOne(id);
    const updated = await this.prisma.user.update({
      where: { id },
      data: dto,
      select: {
        id: true, email: true, firstName: true, lastName: true,
        role: true, status: true, district: true,
      },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'User', entityId: id,
      oldValues: user, newValues: updated,
    });

    return updated;
  }

  async changeRole(id: string, role: UserRole, actorId: string) {
    const user = await this.findOne(id);
    if (user.role === UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot change role of Super Admin');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, role: true },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'User', entityId: id,
      oldValues: { role: user.role }, newValues: { role },
    });

    return updated;
  }

  async suspend(id: string, reason: string, actorId: string) {
    await this.findOne(id);
    const updated = await this.prisma.user.update({
      where: { id },
      data: { status: UserStatus.SUSPENDED },
    });

    await this.auditService.log({
      actorId, action: 'UPDATE', entityType: 'User', entityId: id,
      newValues: { status: UserStatus.SUSPENDED, reason },
    });

    this.eventEmitter.emit('user.suspended', { userId: id, reason });
    return updated;
  }

  async blacklist(id: string, reason: string, evidence: any, actorId: string) {
    await this.findOne(id);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { status: UserStatus.BLACKLISTED, fraudRiskLevel: 'CRITICAL' },
      }),
      this.prisma.userBlacklist.upsert({
        where: { userId: id },
        create: { userId: id, reason, evidence, blacklistedById: actorId },
        update: { reason, evidence, liftedAt: null },
      }),
    ]);

    await this.auditService.log({
      actorId, action: 'BLACKLIST', entityType: 'User', entityId: id,
      metadata: { reason },
    });

    this.eventEmitter.emit('user.blacklisted', { userId: id, reason });
    return { message: 'User blacklisted' };
  }

  async activate(id: string, actorId: string) {
    await this.findOne(id);
    const updated = await this.prisma.user.update({
      where: { id },
      data: { status: UserStatus.ACTIVE },
    });

    await this.auditService.log({
      actorId, action: 'RESTORE', entityType: 'User', entityId: id,
      newValues: { status: UserStatus.ACTIVE },
    });

    return updated;
  }
}
