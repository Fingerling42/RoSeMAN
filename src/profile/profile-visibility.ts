import type { SensorProfile } from '../database/schemas/sensor-profile.schema.js';

export interface ShownProfile {
  description: string;
  images: string[];
  /** Taken down by a moderator: clients show nothing and say so. */
  hidden: boolean;
}

/** What a client may see of a profile after moderation. */
export function shownProfile(
  p: Pick<SensorProfile, 'ready_cid' | 'description' | 'images'> &
    Partial<Pick<SensorProfile, 'hidden_cid' | 'hidden_images'>>,
  ownerBanned: boolean,
): ShownProfile {
  if (!p.ready_cid) return { description: '', images: [], hidden: false };
  if (ownerBanned || (p.hidden_cid && p.hidden_cid === p.ready_cid))
    return { description: '', images: [], hidden: true };
  const off = new Set(p.hidden_images ?? []);
  return {
    description: p.description,
    images: p.images.filter((c) => !off.has(c)),
    hidden: false,
  };
}
