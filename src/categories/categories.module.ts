// ═══════════════════════════════════════════════════════════════
// CATEGORIES MODULE — Dynamic Government Group Category System
// ═══════════════════════════════════════════════════════════════

// ── categories.module.ts ────────────────────────────────────────
import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [CategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
