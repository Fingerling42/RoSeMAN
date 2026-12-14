import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProfileBanDocument = HydratedDocument<ProfileBan>;

/** An owner whose profiles are not shown at all, new versions included. */
@Schema({ collection: 'profile_bans', timestamps: true })
export class ProfileBan {
  @Prop({ required: true, type: String, unique: true })
  owner!: string;

  @Prop({ type: String, default: null })
  reason!: string | null;
}

export const ProfileBanSchema = SchemaFactory.createForClass(ProfileBan);
