import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import slugify from 'slugify';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { PaginationDto } from '../common/dto/pagination.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private prisma: PrismaService,
    private auditService: AuditService,
    private eventEmitter: EventEmitter2,
  ) {}

  async create(dto: CreateCategoryDto, actorId: string) {
    const slug = slugify(dto.name, { lower: true, strict: true });

    const existing = await this.prisma.category.findFirst({
      where: { OR: [{ name: dto.name }, { slug }], deletedAt: null },
    });
    if (existing) {
      throw new ConflictException(`Category "${dto.name}" already exists`);
    }

    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) throw new BadRequestException('Parent category not found');
    }

    const category = await this.prisma.category.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        isActive: dto.isActive ?? true,
        parentId: dto.parentId ?? null,
        createdById: actorId,
      },
      include: { parent: true, children: true },
    });

    await this.auditService.log({
      actorId,
      action: 'CREATE',
      entityType: 'Category',
      entityId: category.id,
      newValues: category,
    });

    this.eventEmitter.emit('category.created', { category });
    return category;
  }

  async findAll(pagination: PaginationDto, includeInactive = false) {
    const { page = 1, limit = 20, search } = pagination;
    const skip = (page - 1) * limit;

    const where: any = {
      deletedAt: null,
      parentId: null, // Only top-level
    };

    if (!includeInactive) where.isActive = true;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          children: {
            where: { deletedAt: null },
            orderBy: { name: 'asc' },
          },
          _count: { select: { groups: true } },
        },
      }),
      this.prisma.category.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, deletedAt: null },
      include: {
        parent: true,
        children: { where: { deletedAt: null }, orderBy: { name: 'asc' } },
        _count: { select: { groups: true, grants: true } },
      },
    });

    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto, actorId: string) {
    const category = await this.findOne(id);
    const oldValues = { ...category };

    if (dto.name && dto.name !== category.name) {
      const slug = slugify(dto.name, { lower: true, strict: true });
      const conflict = await this.prisma.category.findFirst({
        where: { slug, id: { not: id }, deletedAt: null },
      });
      if (conflict) throw new ConflictException('Category name already taken');

      (dto as any).slug = slug;
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: dto,
      include: { parent: true, children: true },
    });

    await this.auditService.log({
      actorId,
      action: 'UPDATE',
      entityType: 'Category',
      entityId: id,
      oldValues,
      newValues: updated,
    });

    this.eventEmitter.emit('category.updated', { category: updated });
    return updated;
  }

  async toggleStatus(id: string, actorId: string) {
    const category = await this.findOne(id);
    const updated = await this.prisma.category.update({
      where: { id },
      data: { isActive: !category.isActive },
    });

    await this.auditService.log({
      actorId,
      action: 'UPDATE',
      entityType: 'Category',
      entityId: id,
      oldValues: { isActive: category.isActive },
      newValues: { isActive: updated.isActive },
    });

    return {
      message: `Category ${updated.isActive ? 'activated' : 'deactivated'}`,
      category: updated,
    };
  }

  async softDelete(id: string, actorId: string) {
    await this.findOne(id);

    const groupCount = await this.prisma.group.count({
      where: { categoryId: id, deletedAt: null },
    });

    if (groupCount > 0) {
      throw new BadRequestException(
        `Cannot delete: ${groupCount} group(s) are using this category`,
      );
    }

    await this.prisma.category.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await this.auditService.log({
      actorId,
      action: 'DELETE',
      entityType: 'Category',
      entityId: id,
    });

    return { message: 'Category deleted' };
  }

  async findAllFlat() {
    return this.prisma.category.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, slug: true, parentId: true },
    });
  }
}
