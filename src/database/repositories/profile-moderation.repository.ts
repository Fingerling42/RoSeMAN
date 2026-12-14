import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ProfileBan,
  type ProfileBanDocument,
} from '../schemas/profile-ban.schema.js';
import {
  ProfileHiddenImage,
  type ProfileHiddenImageDocument,
} from '../schemas/profile-hidden-image.schema.js';
import {
  ProfileReport,
  type ProfileReportDocument,
  type ProfileReportReason,
} from '../schemas/profile-report.schema.js';

export interface NewProfileReport {
  sensor_id: string;
  owner: string;
  profile_cid: string;
  image: string | null;
  reason: ProfileReportReason;
  details: string;
}

export type StoredProfileReport = ProfileReport & {
  _id: Types.ObjectId;
  createdAt: Date;
};

/** Reports about sensor profiles and owners banned from showing one. */
@Injectable()
export class ProfileModerationRepository {
  constructor(
    @InjectModel(ProfileReport.name)
    private readonly reports: Model<ProfileReportDocument>,
    @InjectModel(ProfileBan.name)
    private readonly bans: Model<ProfileBanDocument>,
    @InjectModel(ProfileHiddenImage.name)
    private readonly hiddenImages: Model<ProfileHiddenImageDocument>,
  ) {}

  /** cid must already be a normalized CIDv1 string. */
  async hideImage(cid: string): Promise<void> {
    await this.hiddenImages.updateOne(
      { cid },
      { $set: { cid } },
      { upsert: true },
    );
  }

  async unhideImage(cid: string): Promise<boolean> {
    return (await this.hiddenImages.deleteOne({ cid })).deletedCount > 0;
  }

  /** Which of these CIDs are taken down. */
  async hiddenAmong(cids: string[]): Promise<Set<string>> {
    if (!cids.length) return new Set();
    const rows = await this.hiddenImages
      .find({ cid: { $in: cids } }, { cid: 1 })
      .lean<{ cid: string }[]>()
      .exec();
    return new Set(rows.map((r) => r.cid));
  }

  async addReport(report: NewProfileReport): Promise<string> {
    const doc = await this.reports.create(report);
    return String(doc._id);
  }

  async listReports(
    openOnly: boolean,
    limit = 50,
  ): Promise<StoredProfileReport[]> {
    return this.reports
      .find(openOnly ? { resolved_at: null } : {})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean<StoredProfileReport[]>()
      .exec();
  }

  /** Closes one report, or every open report of a sensor when id is a sensor address. */
  async resolve(idOrSensor: string, resolution: string): Promise<number> {
    const filter =
      Types.ObjectId.isValid(idOrSensor) && idOrSensor.length === 24
        ? { _id: idOrSensor, resolved_at: null }
        : { sensor_id: idOrSensor, resolved_at: null };
    const res = await this.reports.updateMany(filter, {
      $set: { resolved_at: new Date(), resolution },
    });
    return res.modifiedCount;
  }

  async ban(owner: string, reason: string | null): Promise<void> {
    await this.bans.updateOne(
      { owner },
      { $set: { owner, reason } },
      { upsert: true },
    );
  }

  async unban(owner: string): Promise<boolean> {
    return (await this.bans.deleteOne({ owner })).deletedCount > 0;
  }

  async isBanned(owner: string): Promise<boolean> {
    return (await this.bans.exists({ owner })) !== null;
  }
}
