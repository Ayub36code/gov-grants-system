import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';

import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { GroupsModule } from './groups/groups.module';
import { GrantsModule } from './grants/grants.module';
import { ApplicationsModule } from './applications/applications.module';
import { ProjectsModule } from './projects/projects.module';
import { WithdrawalsModule } from './withdrawals/withdrawals.module';
import { FinanceModule } from './finance/finance.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AuditModule } from './audit/audit.module';
import { FraudModule } from './fraud/fraud.module';
import { HealthModule } from './common/health/health.module';
import { validate } from './common/config/env.validation';

@Module({
  imports: [
    // ── Config
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
      envFilePath: ['.env.local', '.env'],
    }),

    // ── Rate Limiting
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 10 },
      { name: 'medium', ttl: 10000, limit: 50 },
      { name: 'long', ttl: 60000, limit: 100 },
    ]),

    // ── Event System
    EventEmitterModule.forRoot({ wildcard: true, delimiter: '.' }),

    // ── Task Scheduling
    ScheduleModule.forRoot(),

    // ── Core
    PrismaModule,
    HealthModule,

    // ── Feature Modules
    AuthModule,
    UsersModule,
    CategoriesModule,
    GroupsModule,
    GrantsModule,
    ApplicationsModule,
    ProjectsModule,
    WithdrawalsModule,
    FinanceModule,
    NotificationsModule,
    AnalyticsModule,
    AuditModule,
    FraudModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
