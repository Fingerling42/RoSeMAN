import type { ProfileModerationRepository } from '../database/repositories/profile-moderation.repository.js';
import type { SensorProfileRepository } from '../database/repositories/sensor-profile.repository.js';
import { moderate } from './moderate-command.js';

function repos() {
  const profiles = {
    hide: jest.fn().mockResolvedValue({ ready_cid: 'bafyV1' }),
    unhide: jest.fn().mockResolvedValue(true),
  };
  const moderation = {
    resolve: jest.fn().mockResolvedValue(2),
    ban: jest.fn(),
    unban: jest.fn().mockResolvedValue(true),
    listReports: jest.fn().mockResolvedValue([]),
    hideImage: jest.fn(),
    unhideImage: jest.fn().mockResolvedValue(true),
  };
  return { profiles, moderation };
}

async function run(args: string[], r = repos()) {
  const out: string[] = [];
  const code = await moderate(
    args,
    r.profiles as unknown as SensorProfileRepository,
    r.moderation as unknown as ProfileModerationRepository,
    (l) => out.push(l),
  );
  return { code, out, ...r };
}

describe('moderate CLI', () => {
  it('hides a profile and closes its reports', async () => {
    const { code, out, moderation } = await run(['hide', 'SENSOR', 'nudity']);
    expect(code).toBe(0);
    expect(moderation.resolve).toHaveBeenCalledWith('SENSOR', 'hidden: nudity');
    expect(out[0]).toContain('2 report(s) resolved');
  });

  it('says so when there is nothing to hide', async () => {
    const r = repos();
    r.profiles.hide.mockResolvedValue(null);
    expect((await run(['hide', 'SENSOR'], r)).code).toBe(1);
  });

  it('bans an owner and prints usage for an unknown command', async () => {
    expect(
      (await run(['ban', 'OWNER', 'spam'])).moderation.ban,
    ).toHaveBeenCalledWith('OWNER', 'spam');
    expect((await run(['delete-everything'])).code).toBe(2);
  });

  it('lists open reports by default', async () => {
    const { moderation, out } = await run(['reports']);
    expect(moderation.listReports).toHaveBeenCalledWith(true);
    expect(out).toEqual(['No open reports.']);
  });
  it('hides a photo everywhere by its CIDv1, whatever form the moderator pasted', async () => {
    const { code, moderation } = await run([
      'hide-image',
      'QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG',
    ]);
    expect(code).toBe(0);
    expect(moderation.hideImage).toHaveBeenCalledWith(
      'bafybeie5nqv6kd3qnfjupgvz34woh3oksc3iau6abmyajn7qvtf6d2ho34',
    );
    expect((await run(['hide-image', 'not-a-cid'])).code).toBe(2);
  });
});
