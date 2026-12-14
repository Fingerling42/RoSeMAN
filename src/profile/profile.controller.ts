import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { CID } from 'multiformats/cid';
import { ProfileModerationRepository } from '../database/repositories/profile-moderation.repository.js';
import { SensorProfileRepository } from '../database/repositories/sensor-profile.repository.js';
import { ProfileReportDto } from './dto/profile-report.dto.js';
import { KuboClient } from './kubo-client.js';
import { shownProfile } from './profile-visibility.js';
import { ReportLimiter } from './report-limiter.js';

export interface SensorProfileView {
  sensor_id: string;
  owner: string;
  description: string;
  /** CIDs; fetch bytes from GET /api/v2/profile/image/:cid */
  images: string[];
  block: number | null;
  /** State of the latest submission: pending while the phone is still uploading. */
  status: string;
  pending_cid: string | null;
  error: string | null;
  /** Taken down by a moderator after a report. */
  hidden: boolean;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function sniffType(head: Uint8Array): string {
  if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg';
  if (head[0] === 0x89 && head[1] === 0x50) return 'image/png';
  if (
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  )
    return 'image/webp';
  return 'application/octet-stream';
}

@Controller('v2/profile')
export class ProfileController {
  private readonly logger = new Logger(ProfileController.name);
  private readonly limiter: ReportLimiter;

  constructor(
    private readonly config: ConfigService,
    private readonly profiles: SensorProfileRepository,
    private readonly kubo: KuboClient,
    private readonly moderation: ProfileModerationRepository,
  ) {
    this.limiter = new ReportLimiter(
      this.config.get<number>('profile.reportsPerHour', 10),
    );
  }

  @Get('node')
  node(): { result: { multiaddrs: string[] } } {
    return {
      result: { multiaddrs: this.config.get<string[]>('profile.kuboP2p', []) },
    };
  }

  @Get('image/:cid')
  async image(
    @Param('cid') cidParam: string,
    @Res() res: Response,
  ): Promise<void> {
    let cid: string;
    try {
      cid = CID.parse(cidParam).toV1().toString();
    } catch {
      throw new NotFoundException();
    }
    // Only images of a shown profile: this is not an open IPFS gateway.
    if (!(await this.isShownImage(cid))) throw new NotFoundException();
    const upstream = await this.kubo.stream(cid, MAX_IMAGE_BYTES, 15000);
    const bytes = new Uint8Array(await upstream.arrayBuffer());
    res
      .status(200)
      .setHeader('Content-Type', sniffType(bytes.subarray(0, 12)))
      .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(bytes));
  }

  @Get(':sensor_id')
  async get(
    @Param('sensor_id') sensorId: string,
  ): Promise<{ result: SensorProfileView | null }> {
    const p = await this.profiles.findBySensor(sensorId);
    if (!p) return { result: null };
    const shown = shownProfile(p, await this.moderation.isBanned(p.owner));
    return {
      result: {
        sensor_id: p.sensor_id,
        owner: p.owner,
        description: shown.description,
        images: shown.images,
        block: p.ready_block ?? null,
        status: p.status,
        pending_cid: p.cid !== p.ready_cid ? p.cid : null,
        error: p.error ?? null,
        hidden: shown.hidden,
      },
    };
  }

  /** Anyone can report a shown profile or one of its photos (App Store guideline 1.2). */
  @Post(':sensor_id/report')
  @HttpCode(200)
  async report(
    @Param('sensor_id') sensorId: string,
    @Body() body: ProfileReportDto,
    @Req() req: Request,
  ): Promise<{ result: 'ok' }> {
    const p = await this.profiles.findBySensor(sensorId);
    const shown = p
      ? shownProfile(p, await this.moderation.isBanned(p.owner))
      : null;
    if (!p?.ready_cid || !shown || (!shown.description && !shown.images.length))
      throw new NotFoundException();
    const image = body.image ?? null;
    if (image && !shown.images.includes(image)) throw new NotFoundException();
    if (!this.limiter.take(clientOf(req)))
      throw new HttpException('Too many reports', HttpStatus.TOO_MANY_REQUESTS);
    const details = (body.details ?? '').trim().slice(0, 500);
    const id = await this.moderation.addReport({
      sensor_id: p.sensor_id,
      owner: p.owner,
      profile_cid: p.ready_cid,
      image,
      reason: body.reason,
      details,
    });
    void this.notify(id, p.sensor_id, body.reason, image, details);
    return { result: 'ok' };
  }

  private async isShownImage(cid: string): Promise<boolean> {
    for (const p of await this.profiles.findShowingImage(cid)) {
      const shown = shownProfile(p, await this.moderation.isBanned(p.owner));
      if (shown.images.includes(cid)) return true;
    }
    return false;
  }

  /** Tells the moderators; a failed webhook never fails the report, it is stored already. */
  private async notify(
    id: string,
    sensorId: string,
    reason: string,
    image: string | null,
    details: string,
  ): Promise<void> {
    const url = this.config.get<string>('profile.reportWebhook', '');
    if (!url) return;
    const site = this.config.get<string>(
      'profile.siteUrl',
      'https://sensors.social',
    );
    const text = [
      `Profile report ${id}: ${reason}${image ? ' (one photo)' : ''}`,
      `${site}/?provider=remote&sensor=${encodeURIComponent(sensorId)}`,
      details ? `Comment: ${details}` : '',
      `Take down: npm run moderate -- ${image ? `hide-image ${image}` : `hide ${sensorId}`}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) this.logger.warn(`report webhook answered ${r.status}`);
    } catch (e) {
      this.logger.warn(`report webhook failed: ${(e as Error).message}`);
    }
  }
}

/** The client address behind our reverse proxy (first X-Forwarded-For hop), for rate limiting only. */
function clientOf(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.ip || 'unknown';
}
