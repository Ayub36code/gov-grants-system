// ── dto/create-group.dto.ts ─────────────────────────────────────
import {
  IsString, IsOptional, IsUUID, IsNumber, MinLength,
  MaxLength, Min, Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';

export class CreateGroupDto {
  @ApiProperty({ example: 'Nakivubo Women Empowerment Group' })
  @IsString() @MinLength(3) @MaxLength(150)
  name: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  description?: string;

  @ApiProperty()
  @IsUUID()
  categoryId: string;

  @ApiProperty({ description: 'User ID of the group leader' })
  @IsUUID()
  leaderId: string;

  @ApiProperty({ example: 'Kampala' })
  @IsString()
  district: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  subCounty?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  village?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsNumber() @Min(-90) @Max(90)
  geoLat?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsNumber() @Min(-180) @Max(180)
  geoLng?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  registrationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  registrationDocument?: string;
}

export class UpdateGroupDto extends PartialType(CreateGroupDto) {}

// ── dto/add-member.dto.ts ───────────────────────────────────────
export class AddMemberDto {
  @ApiProperty()
  @IsUUID()
  userId: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString()
  notes?: string;
}

// ── dto/remove-member.dto.ts ────────────────────────────────────
export class RemoveMemberDto {
  @ApiProperty()
  @IsString() @MinLength(5)
  reason: string;
}
