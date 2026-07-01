// ═══════════════════════════════════════════════════════════════
// GRANTS MODULE — Full grant lifecycle management
// ═══════════════════════════════════════════════════════════════

// ── grants.module.ts
import { Module } from '@nestjs/common';
import { GrantsController } from './grants.controller';
import { GrantsService } from './grants.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [GrantsController],
  providers: [GrantsService],
  exports: [GrantsService],
})
export class GrantsModule {}
