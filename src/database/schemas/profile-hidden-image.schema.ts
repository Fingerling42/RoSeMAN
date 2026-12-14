import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProfileHiddenImageDocument = HydratedDocument<ProfileHiddenImage>;

/** A photo taken down everywhere, by its CIDv1: in any profile, any version, any owner. */
@Schema({ collection: 'profile_hidden_images', timestamps: true })
export class ProfileHiddenImage {
  @Prop({ required: true, type: String, unique: true })
  cid!: string;
}

export const ProfileHiddenImageSchema =
  SchemaFactory.createForClass(ProfileHiddenImage);
