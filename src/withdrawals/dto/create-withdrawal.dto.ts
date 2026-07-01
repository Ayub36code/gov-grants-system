// ── dto/create-withdrawal.dto.ts ─────────────────────────────────
import {
  IsString, IsNumber, IsUUID, IsOptional, IsObject,
  Min, MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateWithdrawalDto {
  @ApiProperty()
  @IsUUID()
  walletId: string;

  @ApiPropertyOptional({ description: 'Link to a project milestone' })
  @IsOptional()
  @IsUUID()
  milestoneId?: string;

  @ApiProperty({ example: 50000 })
  @IsNumber()
  @Min(1)
  amount: number;

  @ApiProperty({ example: 'Purchase of construction materials for Phase 2' })
  @IsString()
  @MinLength(10)
  purpose: string;

  @ApiProperty({
    description: 'Itemized budget breakdown',
    example: { items: [{ description: 'Cement bags', amount: 20000 }] },
  })
  @IsObject()
  budgetBreakdown: Record<string, any>;
}

// ── dto/approve-withdrawal.dto.ts ────────────────────────────────
import { IsEnum } from 'class-validator';

export class ApproveWithdrawalDto {
  @ApiProperty({ description: 'The unique raw token sent to this member' })
  @IsString()
  token: string;

  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsEnum(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({ description: 'Required if decision is REJECTED' })
  @IsOptional()
  @IsString()
  reason?: string;
}
