import type { ProfileModerationRepository } from '../database/repositories/profile-moderation.repository.js';
import type { SensorProfileRepository } from '../database/repositories/sensor-profile.repository.js';
import { CID } from 'multiformats/cid';

/** The CID as the API serves it (CIDv1), or null when it is not a CID. */
function cidV1(raw: string): string | null {
  try {
    return CID.parse(raw).toV1().toString();
  } catch {
    return null;
  }
}

/** The moderation commands of scripts/moderate.ts, apart from the Nest bootstrap so they can be tested. */
const USAGE =
  'usage: moderate reports [--all] | hide <sensor> [reason] | unhide <sensor> | hide-image <cid> | unhide-image <cid> | ban <owner> [reason] | unban <owner> | resolve <report-id|sensor> [note]';

export async function moderate(
  args: string[],
  profiles: SensorProfileRepository,
  moderation: ProfileModerationRepository,
  out: (line: string) => void,
): Promise<number> {
  const [cmd, target, ...rest] = args;
  const note = rest.join(' ') || null;
  switch (cmd) {
    case 'reports': {
      const list = await moderation.listReports(target !== '--all');
      if (!list.length) out('No open reports.');
      for (const r of list)
        out(
          [
            String(r._id),
            r.createdAt.toISOString().slice(0, 16).replace('T', ' '),
            r.reason,
            r.sensor_id,
            r.image ? `photo ${r.image}` : 'profile',
            r.details ? `"${r.details}"` : '',
            r.resolved_at ? `resolved: ${r.resolution}` : 'OPEN',
          ]
            .filter(Boolean)
            .join('  '),
        );
      return 0;
    }
    case 'hide': {
      if (!target) break;
      const p = await profiles.hide(target, note);
      if (!p) {
        out(`No shown profile for ${target}.`);
        return 1;
      }
      const n = await moderation.resolve(
        target,
        `hidden${note ? `: ${note}` : ''}`,
      );
      out(
        `Hidden version ${p.ready_cid} of ${target}; ${n} report(s) resolved.`,
      );
      return 0;
    }
    case 'unhide':
      if (!target) break;
      out(
        (await profiles.unhide(target))
          ? `Shown again: ${target}.`
          : `No profile for ${target}.`,
      );
      return 0;
    case 'hide-image': {
      const cid = target ? cidV1(target) : null;
      if (!cid) break;
      await moderation.hideImage(cid);
      const n = await moderation.resolve(cid, 'image hidden');
      out(`Photo ${cid} hidden everywhere; ${n} report(s) resolved.`);
      return 0;
    }
    case 'unhide-image': {
      const cid = target ? cidV1(target) : null;
      if (!cid) break;
      out(
        (await moderation.unhideImage(cid))
          ? `Photo ${cid} shown again.`
          : `Photo ${cid} was not hidden.`,
      );
      return 0;
    }
    case 'ban':
      if (!target) break;
      await moderation.ban(target, note);
      out(`Owner ${target} banned: none of their profiles is shown.`);
      return 0;
    case 'unban':
      if (!target) break;
      out(
        (await moderation.unban(target))
          ? `Owner ${target} unbanned.`
          : `${target} was not banned.`,
      );
      return 0;
    case 'resolve':
      if (!target) break;
      out(
        `${await moderation.resolve(target, note ?? 'kept')} report(s) resolved.`,
      );
      return 0;
  }
  out(USAGE);
  return 2;
}
