import { NotFoundException, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Request } from 'express';
import type { ProfileModerationRepository } from '../database/repositories/profile-moderation.repository.js';
import type { SensorProfileRepository } from '../database/repositories/sensor-profile.repository.js';
import { ProfileReportDto } from './dto/profile-report.dto.js';
import type { KuboClient } from './kubo-client.js';
import { ProfileController } from './profile.controller.js';

const SENSOR = '4CaBSJ3yehGfdZLjvjuh5a9yCEwQp1Vsun23MVNRMpUMG8FG';
const OWNER = '4DNwgnBok7JMstwVXxL5oTJH5wTHoUXKtbTMYL5a3pCwsCCq';
const PROFILE = {
  sensor_id: SENSOR,
  owner: OWNER,
  cid: 'bafyV1',
  ready_cid: 'bafyV1',
  ready_block: 6200558,
  status: 'ready',
  error: null,
  description: 'Test profile: home balcony',
  images: ['bafyA', 'bafyB'],
  hidden_cid: null as string | null,
  hidden_images: [] as string[],
};

function setup(
  opts: {
    kuboP2p?: string[];
    webhook?: string;
    perHour?: number;
    banned?: boolean;
    profile?: typeof PROFILE | null;
  } = {},
) {
  const cfg: Record<string, unknown> = {
    'profile.kuboP2p': opts.kuboP2p ?? [],
    'profile.reportWebhook': opts.webhook ?? '',
    'profile.reportsPerHour': opts.perHour ?? 10,
    'profile.siteUrl': 'https://sensors.social',
  };
  const config = {
    get: (k: string, d?: unknown) => cfg[k] ?? d,
  } as unknown as ConfigService;
  const profile = opts.profile === undefined ? { ...PROFILE } : opts.profile;
  const profiles = {
    findBySensor: jest.fn().mockResolvedValue(profile),
    findShowingImage: jest.fn().mockResolvedValue(profile ? [profile] : []),
  } as unknown as SensorProfileRepository;
  const moderation = {
    isBanned: jest.fn().mockResolvedValue(opts.banned ?? false),
    addReport: jest.fn().mockResolvedValue('65f0a0a0a0a0a0a0a0a0a0a0'),
  } as unknown as ProfileModerationRepository & { addReport: jest.Mock };
  const ctl = new ProfileController(
    config,
    profiles,
    {} as KuboClient,
    moderation,
  );
  return { ctl, moderation, profiles };
}

const req = (ip = '203.0.113.5') =>
  ({
    headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` },
    ip: '10.0.0.1',
  }) as unknown as Request;

describe('GET /api/v2/profile/node', () => {
  it('tells the phone where to hand over the photos', () => {
    const addr =
      '/dns4/roseman.example/tcp/443/wss/p2p/12D3KooWDjv73TxiuxMQVPHYQmHr3uNjbUZuAMpbmzfevXonQvgC';
    expect(setup({ kuboP2p: [addr] }).ctl.node()).toEqual({
      result: { multiaddrs: [addr] },
    });
  });

  it('answers with no addresses when this RoSeMAN takes no uploads', () => {
    expect(setup().ctl.node()).toEqual({ result: { multiaddrs: [] } });
  });
});

describe('GET /api/v2/profile/:sensor_id', () => {
  it('serves a profile and says it is not hidden', async () => {
    const { result } = await setup().ctl.get(SENSOR);
    expect(result).toMatchObject({ images: ['bafyA', 'bafyB'], hidden: false });
  });

  it('serves an empty, hidden profile after a moderator took the version down', async () => {
    const { result } = await setup({
      profile: { ...PROFILE, hidden_cid: 'bafyV1' },
    }).ctl.get(SENSOR);
    expect(result).toMatchObject({ description: '', images: [], hidden: true });
  });

  it('hides the profiles of a banned owner', async () => {
    const { result } = await setup({ banned: true }).ctl.get(SENSOR);
    expect(result?.hidden).toBe(true);
  });
});

describe('POST /api/v2/profile/:sensor_id/report', () => {
  it('stores the report with the version that was on screen', async () => {
    const { ctl, moderation } = setup();
    await expect(
      ctl.report(SENSOR, { reason: 'spam', details: ' ads ' }, req()),
    ).resolves.toEqual({ result: 'ok' });
    expect(moderation.addReport).toHaveBeenCalledWith({
      sensor_id: SENSOR,
      owner: OWNER,
      profile_cid: 'bafyV1',
      image: null,
      reason: 'spam',
      details: 'ads',
    });
  });

  it('takes a report about one photo of the profile', async () => {
    const { ctl, moderation } = setup();
    await ctl.report(SENSOR, { reason: 'personal', image: 'bafyB' }, req());
    expect(moderation.addReport).toHaveBeenCalledWith(
      expect.objectContaining({ image: 'bafyB' }),
    );
  });

  it('answers 404 for a sensor without a shown profile, a hidden one, or a photo not in it', async () => {
    await expect(
      setup({ profile: null }).ctl.report(SENSOR, { reason: 'spam' }, req()),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      setup({ profile: { ...PROFILE, hidden_cid: 'bafyV1' } }).ctl.report(
        SENSOR,
        { reason: 'spam' },
        req(),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      setup().ctl.report(SENSOR, { reason: 'spam', image: 'bafyZ' }, req()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 429 over the hourly limit of one client', async () => {
    const { ctl } = setup({ perHour: 1 });
    await ctl.report(SENSOR, { reason: 'spam' }, req());
    await expect(
      ctl.report(SENSOR, { reason: 'spam' }, req()),
    ).rejects.toMatchObject({ status: 429 } as Partial<HttpException>);
    await expect(
      ctl.report(SENSOR, { reason: 'spam' }, req('198.51.100.7')),
    ).resolves.toEqual({ result: 'ok' });
  });

  it('tells the moderators through the webhook with the take-down command', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    await setup({ webhook: 'https://hooks.example/abc' }).ctl.report(
      SENSOR,
      { reason: 'sexual' },
      req(),
    );
    await new Promise((r) => setImmediate(r));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as RequestInit).body as string,
    ) as { text: string };
    expect(body.text).toContain('sexual');
    expect(body.text).toContain(`npm run moderate -- hide ${SENSOR}`);
    fetchMock.mockRestore();
  });

  it('rejects an unknown reason in the body', async () => {
    const errs = await validate(
      plainToInstance(ProfileReportDto, { reason: 'boring' }),
    );
    expect(errs.map((e) => e.property)).toEqual(['reason']);
    expect(
      await validate(
        plainToInstance(ProfileReportDto, { reason: 'hate', details: 'x' }),
      ),
    ).toEqual([]);
  });
});

describe('GET /api/v2/profile/image/:cid', () => {
  it('serves no photo hidden by a moderator', async () => {
    const { ctl } = setup({
      profile: { ...PROFILE, hidden_images: ['bafyA'] },
    });
    const isShown = (
      ctl as unknown as { isShownImage(c: string): Promise<boolean> }
    ).isShownImage.bind(ctl);
    expect(await isShown('bafyA')).toBe(false);
    expect(await isShown('bafyB')).toBe(true);
  });
});
