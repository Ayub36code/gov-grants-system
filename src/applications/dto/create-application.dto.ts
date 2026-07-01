import {
  IsString, IsNumber, IsUUID, IsObject, Min, MinLength, IsEnum, IsOptional,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateApplicationDto {
  @ApiProperty() @IsUUID() grantId: string;
  @ApiProperty() @IsUUID() groupId: string;

  @ApiProperty({ example: 'Community Borehole Construction Project' })
  @IsString() @MinLength(5)
  proposalTitle: string;

  @ApiProperty() @IsString() @MinLength(50)
  proposalSummary: string;

  @ApiProperty() @IsObject()
  budgetBreakdown: Record<string, any>;

  @ApiProperty({ example: 5000000 })
  @IsNumber() @Min(1)
  requestedAmount: number;
}

export class ReviewApplicationDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber() @Min(0)
  score: number;

  @ApiPropertyOptional() @IsOptional() @IsString()
  comment?: string;

  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'NEEDS_INFO'] })
  @IsEnum(['APPROVED', 'REJECTED', 'NEEDS_INFO'])
  decision: string;
}
