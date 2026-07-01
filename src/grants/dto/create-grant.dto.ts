import {
  IsString, IsNumber, IsUUID, IsOptional, IsObject,
  IsDateString, Min, MinLength, MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateGrantDto {
  @ApiProperty({ example: 'Women Empowerment Development Fund 2025' })
  @IsString() @MinLength(5) @MaxLength(200)
  title: string;

  @ApiProperty()
  @IsString() @MinLength(20)
  description: string;

  @ApiProperty()
  @IsUUID()
  categoryId: string;

  @ApiProperty({ example: 50000000 })
  @IsNumber() @Min(1)
  fundingAmount: number;

  @ApiProperty({ example: 1000000 })
  @IsNumber() @Min(1)
  minRequestAmount: number;

  @ApiProperty({ example: 10000000 })
  @IsNumber() @Min(1)
  maxRequestAmount: number;

  @ApiPropertyOptional({ default: 'UGX' })
  @IsOptional() @IsString()
  currency?: string;

  @ApiProperty({ description: 'JSON rules for eligibility' })
  @IsObject()
  eligibilityRules: Record<string, any>;

  @ApiProperty({ example: '2025-06-30T00:00:00.000Z' })
  @IsDateString()
  applicationDeadline: string;

  @ApiPropertyOptional()
  @IsOptional() @IsDateString()
  projectStartDate?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsDateString()
  projectEndDate?: string;

  @ApiPropertyOptional({ description: 'Milestone structure template for projects' })
  @IsOptional() @IsObject()
  milestoneTemplate?: Record<string, any>;

  @ApiPropertyOptional({ description: 'List of required documents' })
  @IsOptional() @IsObject()
  requiredDocuments?: Record<string, any>;
}

export class UpdateGrantDto extends PartialType(CreateGrantDto) {}
