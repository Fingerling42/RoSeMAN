import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  PROFILE_REPORT_REASONS,
  type ProfileReportReason,
} from '../../database/schemas/profile-report.schema.js';

export class ProfileReportDto {
  @IsIn(PROFILE_REPORT_REASONS)
  reason!: ProfileReportReason;

  /** CID of the one photo reported; absent for the whole profile. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  image?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
}
