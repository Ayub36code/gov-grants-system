import {
  IsString, IsNumber, IsOptional, IsUUID, IsBoolean,
  IsDateString, IsEnum, Min, MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateMilestoneDto {
  @ApiProperty() @IsString() @MinLength(3) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiProperty({ example: 1 }) @IsNumber() @Min(1) orderIndex: number;
  @ApiProperty({ example: 2000000 }) @IsNumber() @Min(0) budgetAllocated: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dueDate?: string;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() releaseOnComplete?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) releaseAmount?: number;
}

export class UpdateMilestoneDto extends PartialType(CreateMilestoneDto) {
  @ApiPropertyOptional({ enum: ['PENDING','IN_PROGRESS','COMPLETED','OVERDUE','REJECTED'] })
  @IsOptional()
  @IsEnum(['PENDING','IN_PROGRESS','COMPLETED','OVERDUE','REJECTED'])
  status?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional() @IsNumber() @Min(0)
  completionPct?: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0)
  budgetUsed?: number;
}

export class AddEvidenceDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() milestoneId?: string;
  @ApiProperty() @IsString() fileName: string;
  @ApiProperty() @IsString() fileUrl: string;
  @ApiProperty({ enum: ['IMAGE','VIDEO','DOCUMENT','RECEIPT','GPS'] })
  @IsEnum(['IMAGE','VIDEO','DOCUMENT','RECEIPT','GPS'])
  fileType: string;
  @ApiProperty() @IsNumber() @Min(1) fileSizeKb: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() geoLat?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() geoLng?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() geoAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() capturedAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}
