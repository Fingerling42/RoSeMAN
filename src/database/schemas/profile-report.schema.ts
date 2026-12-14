import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProfileReportDocument = HydratedDocument<ProfileReport>;

export const PROFILE_REPORT_REASONS = [
  'sexual',
  'violent',
  'hate',
  'spam',
  'personal',
  'other',
] as const;
export type ProfileReportReason = (typeof PROFILE_REPORT_REASONS)[number];

/**
 * A report about a shown sensor profile (App Store guideline 1.2). Who reported is not
 * stored: no account, no address — rate limiting happens in memory.
 */
@Schema({ collection: 'profile_reports', timestamps: true })
export class ProfileReport {
  @Prop({ required: true, type: String, index: true })
  sensor_id!: string;

  @Prop({ required: true, type: String })
  owner!: string;

  /** The profile version that was on screen. */
  @Prop({ required: true, type: String })
  profile_cid!: string;

  /** Set when one photo was reported. */
  @Prop({ type: String, default: null })
  image!: string | null;

  @Prop({ required: true, type: String, enum: PROFILE_REPORT_REASONS })
  reason!: ProfileReportReason;

  @Prop({ type: String, default: '' })
  details!: string;

  @Prop({ type: Date, default: null, index: true })
  resolved_at!: Date | null;

  /** What the moderator did: hidden, image hidden, banned, kept. */
  @Prop({ type: String, default: null })
  resolution!: string | null;
}

export const ProfileReportSchema = SchemaFactory.createForClass(ProfileReport);
