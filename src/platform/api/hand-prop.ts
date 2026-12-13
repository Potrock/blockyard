import type { AssetPack } from './asset-pack';
import { findModel, resolveAsset } from './pack-model';
import { colors, materials } from './materials';
import type { CosmeticModel } from './types';
import { fitsProp, PALM_SPAN } from '../character/prop';

type Triple = [number, number, number];

/** Optional contact authored by an asset creator. Independent of the project,
 * hand, pack ID and voxel finish. */
export interface HandFit {
  /** Both supports a single object from below. Its hand is the quest slot. */
  mount: 'wrist' | 'palm' | 'handle' | 'support' | 'both';
  /** Metres between palm contacts. Only for mount both. */
  span?: number;
  scale: number;
  offset: Triple;
  rotation: Triple;
  angle: Triple;
}

/** Projects store a complete copy, so updating a pack never refits a game. */
export interface HandProp extends HandFit {
  hand: 'left' | 'right';
  asset: string;
  /** Optional per-game default on the avatar. A Carry action has its own share flag. */
  share?: boolean;
}

function vector(value: unknown, label: string, bound: number): Triple {
  if (value === undefined) return [0, 0, 0];
  if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => Number.isFinite(n) && Math.abs(n) <= bound))
    throw Error(label + ' needs three finite numbers within ±' + bound + '.');
  return [...value] as Triple;
}

/** One cell of the recipe becomes exactly one micro-voxel. Preserve the
 * proportions, and put the pivot at the geometric centre of its bounds. */
export function handRecipe(packs: readonly AssetPack[], key: string) {
  const { asset, finish } = resolveAsset(packs, key);
  const paint = materials(finish);
  const pivot: Triple = [0, 0, 0];
  const mid = [0, 1, 2].map((a) => {
    const low = Math.min(...asset.boxes.map((b) => Number(b[a])));
    const high = Math.max(...asset.boxes.map((b) => Number(b[a]) + Number(b[a + 3])));
    // Baking uses integer cells. Carry a half-cell remainder into the local
    // pivot so even and odd sizes both stay centred through rotations.
    const centre = (high + low) / 2;
    pivot[a] = (centre - Math.round(centre)) / 4;
    return Math.round(centre);
  });
  const model: CosmeticModel = {
    boxes: asset.boxes.map(([x, y, z, w, h, d, role]) => ({
      from: [(x - mid[0]) / 4, (y - mid[1]) / 4, (z - mid[2]) / 4],
      to: [(x + w - mid[0]) / 4, (y + h - mid[1]) / 4, (z + d - mid[2]) / 4],
      color: '#' + colors[paint[role]].toString(16).padStart(6, '0'),
      round: 0,
      ...(paint[role] === 'glowstone' ? { glow: true } : {}),
    })),
  };
  if (!fitsProp(model)) throw Error(key + ' is too complex for a hand prop. Reduce overlapping boxes.');
  return { model, scale: 64 / asset.unit, pivot };
}

export function readHandFit(input: unknown, label = 'handFit'): HandFit {
  const v = input as HandFit;
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).some((k) => !['mount', 'span', 'offset', 'rotation', 'angle', 'scale'].includes(k))
  )
    throw Error(label + ' needs a mount and optional scale, offset, rotation and angle.');
  const { mount, scale = 1, span } = v;
  if (!['palm', 'wrist', 'handle', 'support', 'both'].includes(mount))
    throw Error(label + '.mount must be wrist, palm, handle, support or both.');
  if (span !== undefined && (mount !== 'both' || !Number.isFinite(span) || span < PALM_SPAN.min || span > PALM_SPAN.max))
    throw Error(label + '.span needs both hands and a distance of 0.16–0.44 metres.');
  const angle = vector(v.angle, label + '.angle', 360);
  if (mount === 'both' && angle.some((n) => n !== 0)) throw Error('Both palms stay level. Use model rotation to turn the prop.');
  if (!Number.isFinite(scale) || scale < 0.001 || scale > 100) throw Error(label + '.scale must be 0.001–100.');
  return {
    mount,
    ...(span !== undefined ? { span } : {}),
    scale,
    offset: vector(v.offset, label + '.offset', 128),
    rotation: vector(v.rotation, label + '.rotation', 360),
    angle,
  };
}

export function savedHandFit(packs: readonly AssetPack[], key: string) {
  const model = findModel(packs, key);
  const fit = model ? model.handFit : resolveAsset(packs, key).asset.handFit;
  return fit && readHandFit(fit);
}

export function readHand(input: unknown, label: string, packs?: readonly AssetPack[]): HandProp {
  const v = input as HandProp;
  if (
    !v ||
    typeof v !== 'object' ||
    Object.keys(v).some((k) => !['hand', 'mount', 'span', 'asset', 'offset', 'rotation', 'angle', 'scale'].includes(k))
  )
    throw Error(label + ' needs a hand, a mount and an installed asset key.');
  const { hand, asset, ...placement } = v;
  if (hand !== 'left' && hand !== 'right') throw Error(label + '.hand must be left or right.');
  const { mount, ...fit } = readHandFit(placement, label);
  if (typeof asset !== 'string' || !/^[a-z][a-z0-9-]{0,31}\/[a-z][a-z0-9-]{0,31}(?: [A-Za-z]{1,22})?$/.test(asset))
    throw Error(label + ' needs an installed model or voxel key.');
  if (packs && !findModel(packs, asset)) handRecipe(packs, asset);
  return { hand, mount, asset, ...fit };
}

export function readHands(input: unknown, packs: readonly AssetPack[]): HandProp[] {
  if (!Array.isArray(input) || input.length > 2) throw Error('Use at most one prop on each hand.');
  const seen = new Set<string>();
  return input.map((v, i) => {
    const label = 'hands[' + i + ']';
    const { share, ...rest } = v && typeof v === 'object' ? v : {};
    if (share !== undefined && typeof share !== 'boolean') throw Error(label + '.share must be true or false.');
    const item = readHand(rest, label, packs);
    if (item.mount === 'both' && input.length > 1) throw Error('A prop carried in both hands needs both slots. Supply just one prop.');
    if (share) item.share = true;
    if (seen.has(item.hand)) throw Error('Use only one attachment on the ' + item.hand + ' hand.');
    seen.add(item.hand);
    return item;
  });
}
