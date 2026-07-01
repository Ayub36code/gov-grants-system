import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Logger } from '@nestjs/common';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private prisma: PrismaService) {}

  // ── System Overview Dashboard
  async getSystemOverview() {
    const [
      totalUsers, totalGroups, totalGrants, totalApplications,
      totalProjects, fraudAlerts, recentTransactions,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.group.count({ where: { deletedAt: null } }),
      this.prisma.grant.count({ where: { deletedAt: null } }),
      this.prisma.application.count(),
      this.prisma.project.count(),
      this.prisma.fraudAlert.count({ where: { isResolved: false } }),
      this.prisma.transaction.findMany({
        take: 10, orderBy: { createdAt: 'desc' },
        select: { id: true, type: true, amount: true, status: true, createdAt: true, walletId: true },
      }),
    ]);

    const [groupsByStatus, appsByStatus, projectsByStatus, grantsByStatus] = await Promise.all([
      this.prisma.group.groupBy({ by: ['status'], _count: true }),
      this.prisma.application.groupBy({ by: ['status'], _count: true }),
      this.prisma.project.groupBy({ by: ['status'], _count: true }),
      this.prisma.grant.groupBy({ by: ['status'], _count: true }),
    ]);

    const totalFunds = await this.prisma.grant.aggregate({
      _sum: { fundingAmount: true, totalDisbursed: true, totalAllocated: true },
    });

    return {
      counts: { totalUsers, totalGroups, totalGrants, totalApplications, totalProjects, fraudAlerts },
      funds: {
        totalProgrammed: totalFunds._sum.fundingAmount ?? 0,
        totalAllocated: totalFunds._sum.totalAllocated ?? 0,
        totalDisbursed: totalFunds._sum.totalDisbursed ?? 0,
      },
      groupsByStatus,
      appsByStatus,
      projectsByStatus,
      grantsByStatus,
      recentTransactions,
    };
  }

  // ── District Performance Dashboard
  async getDistrictDashboard() {
    const groups = await this.prisma.group.findMany({
      where: { deletedAt: null },
      select: {
        district: true,
        status: true,
        financialScore: true,
        completionRate: true,
        fraudRiskLevel: true,
      },
    });

    const districtMap: Record<string, any> = {};
    for (const g of groups) {
      if (!districtMap[g.district]) {
        districtMap[g.district] = {
          district: g.district,
          totalGroups: 0, verifiedGroups: 0, suspendedGroups: 0,
          avgFinancialScore: 0, avgCompletionRate: 0,
          highRiskGroups: 0, scoreSum: 0, completionSum: 0,
        };
      }
      const d = districtMap[g.district];
      d.totalGroups++;
      d.scoreSum += g.financialScore;
      d.completionSum += g.completionRate;
      if (g.status === 'VERIFIED') d.verifiedGroups++;
      if (g.status === 'SUSPENDED') d.suspendedGroups++;
      if (g.fraudRiskLevel === 'HIGH' || g.fraudRiskLevel === 'CRITICAL') d.highRiskGroups++;
    }

    for (const d of Object.values(districtMap)) {
      d.avgFinancialScore = d.totalGroups > 0 ? d.scoreSum / d.totalGroups : 0;
      d.avgCompletionRate = d.totalGroups > 0 ? d.completionSum / d.totalGroups : 0;
      delete d.scoreSum;
      delete d.completionSum;
    }

    return Object.values(districtMap).sort((a: any, b: any) => b.avgFinancialScore - a.avgFinancialScore);
  }

  // ── Group Rankings
  async getGroupRankings(categoryId?: string, district?: string) {
    const where: any = { deletedAt: null, status: 'VERIFIED' };
    if (categoryId) where.categoryId = categoryId;
    if (district) where.district = { contains: district, mode: 'insensitive' };

    return this.prisma.group.findMany({
      where,
      orderBy: [
        { financialScore: 'desc' },
        { completionRate: 'desc' },
        { grantEfficiencyScore: 'desc' },
      ],
      take: 50,
      select: {
        id: true, name: true, district: true,
        financialScore: true, transparencyScore: true,
        participationScore: true, completionRate: true,
        grantEfficiencyScore: true, fraudRiskScore: true, fraudRiskLevel: true,
        category: { select: { name: true } },
        _count: { select: { applications: true, members: true } },
      },
    });
  }

  // ── Grant Utilization Report
  async getGrantUtilizationReport() {
    const grants = await this.prisma.grant.findMany({
      where: { deletedAt: null },
      include: {
        category: { select: { name: true } },
        _count: { select: { applications: true } },
      },
    });

    return grants.map(g => ({
      id: g.id, title: g.title, category: g.category.name, status: g.status,
      fundingAmount: g.fundingAmount, totalAllocated: g.totalAllocated,
      totalDisbursed: g.totalDisbursed,
      utilization: Number(g.fundingAmount) > 0
        ? (Number(g.totalDisbursed) / Number(g.fundingAmount)) * 100 : 0,
      applicationCount: g._count.applications,
    }));
  }

  // ── Fraud Risk Report
  async getFraudRiskReport() {
    const [alerts, highRiskGroups, highRiskUsers] = await Promise.all([
      this.prisma.fraudAlert.findMany({
        where: { isResolved: false },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.group.findMany({
        where: { fraudRiskLevel: { in: ['HIGH', 'CRITICAL'] }, deletedAt: null },
        select: {
          id: true, name: true, district: true, fraudRiskScore: true, fraudRiskLevel: true, status: true,
          category: { select: { name: true } },
        },
      }),
      this.prisma.user.findMany({
        where: { fraudRiskLevel: { in: ['HIGH', 'CRITICAL'] }, deletedAt: null },
        select: {
          id: true, firstName: true, lastName: true, email: true,
          fraudRiskScore: true, fraudRiskLevel: true, status: true, district: true,
        },
      }),
    ]);

    return { unresolvedAlerts: alerts.length, alerts, highRiskGroups, highRiskUsers };
  }

  // ── Category Summary
  async getCategorySummary() {
    const categories = await this.prisma.category.findMany({
      where: { deletedAt: null, isActive: true },
      include: {
        _count: { select: { groups: true, grants: true } },
      },
    });

    const results = [];
    for (const cat of categories) {
      const groupIds = await this.prisma.group.findMany({
        where: { categoryId: cat.id, deletedAt: null },
        select: { id: true },
      });

      const appCount = await this.prisma.application.count({
        where: { group: { categoryId: cat.id } },
      });

      const fundTotal = await this.prisma.grant.aggregate({
        where: { categoryId: cat.id },
        _sum: { totalDisbursed: true, fundingAmount: true },
      });

      results.push({
        id: cat.id, name: cat.name, slug: cat.slug,
        totalGroups: cat._count.groups, totalGrants: cat._count.grants,
        totalApplications: appCount,
        totalFunding: fundTotal._sum.fundingAmount ?? 0,
        totalDisbursed: fundTotal._sum.totalDisbursed ?? 0,
      });
    }

    return results;
  }

  // ── Scheduled: Recalculate group scores nightly
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async recalculateGroupScores() {
    this.logger.log('Running nightly group score recalculation...');

    const groups = await this.prisma.group.findMany({
      where: { status: 'VERIFIED', deletedAt: null },
      include: {
        members: { where: { isActive: true } },
        applications: {
          include: {
            project: { include: { milestones: true } },
            wallet: { include: { transactions: true } },
          },
        },
      },
    });

    for (const group of groups) {
      const scores = this.computeGroupScores(group);
      await this.prisma.group.update({
        where: { id: group.id },
        data: scores,
      });
    }

    this.logger.log(`Recalculated scores for ${groups.length} groups`);
  }

  private computeGroupScores(group: any) {
    const totalMembers = group.members.length;
    const approvedApps = group.applications.filter((a: any) => a.status === 'APPROVED');

    // Completion rate
    const projects = approvedApps.map((a: any) => a.project).filter(Boolean);
    const completionRate = projects.length > 0
      ? projects.reduce((s: number, p: any) => s + p.completionPct, 0) / projects.length
      : 0;

    // Financial accountability: disbursed vs withdrawn
    let financialScore = 50;
    for (const app of approvedApps) {
      if (app.wallet?.transactions?.length > 0) {
        const disbursed = app.wallet.transactions
          .filter((t: any) => t.type === 'GRANT_DISBURSEMENT' && t.status === 'COMPLETED')
          .reduce((s: number, t: any) => s + Number(t.amount), 0);
        const withdrawn = app.wallet.transactions
          .filter((t: any) => t.type === 'WITHDRAWAL' && t.status === 'COMPLETED')
          .reduce((s: number, t: any) => s + Number(t.amount), 0);
        if (disbursed > 0) financialScore = Math.min(100, (withdrawn / disbursed) * 100);
      }
    }

    // Participation: members with approval token decisions
    const participationScore = totalMembers > 0 ? Math.min(100, totalMembers * 10) : 0;

    return {
      completionRate,
      financialScore,
      participationScore,
      grantEfficiencyScore: (completionRate + financialScore) / 2,
      transparencyScore: Math.min(100, completionRate * 0.5 + financialScore * 0.5),
    };
  }
}
