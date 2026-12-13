import type { ModelSpec, PlayerOptions } from '../api/types';
import { CHARACTER_SCHEME } from './look';

/** The fixed set a player can request. Games can still play any of their own clips. */
export const emotes = [
  { key: 'wave', label: 'Wave', clip: 'wave', time: 0.44, yaw: 0.18 },
  { key: 'nod', label: 'Nod', clip: 'nod', time: 0.18, yaw: -0.34 },
  { key: 'point', label: 'Point', clip: 'point', time: 0.43, yaw: 0.99 },
  { key: 'tip', label: 'Hat tip', clip: 'tip_hat', time: 0.61, yaw: -0.14 },
  { key: 'cheer', label: 'Cheer', clip: 'victory', time: 0.94, yaw: 0.17 },
] as const;
export type Emote = (typeof emotes)[number];

export function emoteClip(gesture: Emote, carrying: boolean) {
  return carrying && gesture.clip !== 'nod' ? gesture.clip + '_left' : gesture.clip;
}

/** Match Avatars.modelOf. An explicit body wins over a skin, then the game's default applies. */
export function canEmote(
  options: PlayerOptions | undefined,
  p: {
    model: ModelSpec | null;
    skin: unknown;
    vehicle: unknown;
    spectating?: boolean;
  },
) {
  if (options?.emotes === false || options?.controller === 'none' || p.spectating || p.vehicle) return false;
  if (p.model) return !!p.model.gltf?.url.startsWith(CHARACTER_SCHEME);
  if (p.skin) return false;
  return options?.model ? !!options.model.gltf?.url.startsWith(CHARACTER_SCHEME) : !options?.skin;
}
