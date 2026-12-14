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
    Partial<Pick<SensorProfile, 'hidden_cid'>>,
  ownerBanned: boolean,
  hiddenImages: ReadonlySet<string> = new Set(),
): ShownProfile {
  if (!p.ready_cid) return { description: '', images: [], hidden: false };
  if (ownerBanned || (p.hidden_cid && p.hidden_cid === p.ready_cid))
    return { description: '', images: [], hidden: true };
  return {
    description: p.description,
    images: p.images.filter((c) => !hiddenImages.has(c)),
    hidden: false,
  };
}
