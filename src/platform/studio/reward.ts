import { Box3, Matrix4, Vector3 } from 'three';
import { findModel, resolveAsset, type AssetPack, type PackAsset, type PackModel } from '../api/asset-pack';
import { materials, type Finish } from '../api/materials';
import type { CosmeticModel } from '../api/types';
import { fitsProp, PROP_GRID } from '../character/prop';
import { hexColor, origin, paintColor, type Block, type XYZ } from './model/design';
import { editableRig } from './model/glb';
import { matrices, withClip } from './model/rig';
import { gridCell, packCells } from './model/sculpt';

export const presets = ['title', 'pack', 'crown'] as const;
export type Reward = (typeof presets)[number] | Wearable;
export interface Wearable {
  slot: 'back' | 'hat';
  asset: string;
  hair?: 'keep' | 'tuck';
  name?: string;
  /** Length of the longest edge and local displacement, in character texels. */
  size: number;
  offset: XYZ;
  turn: 0 | 90 | 180 | 270;
}

export function defaultSize(slot: Wearable['slot']) {
  return slot === 'hat' ? 8.5 : 7.5;
}

export function readReward(value: unknown, packs: readonly AssetPack[]): Reward {
  if (typeof value === 'string' && presets.some((k) => k === value)) return value as Reward;
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).some((k) => !['asset', 'slot', 'size', 'name', 'offset', 'turn', 'hair'].includes(k))
  )
    throw Error('Choose title, crown, pack or a wearable with a slot and an installed asset.');
  const { slot, asset, name, hair, offset = origin, turn = 0 } = value as Wearable;
  if (slot !== 'hat' && slot !== 'back') throw Error('Wearable slot must be hat or back.');
  if (hair !== undefined && (slot !== 'hat' || (hair !== 'keep' && hair !== 'tuck')))
    throw Error('Choose keep or tuck for hair under a hat.');
  if (typeof asset !== 'string' || asset.length > 90 || !asset.includes('/')) throw Error('Choose an installed pack asset for the reward.');
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 42 || /[\u0000-\u001f\u007f]/.test(name)))
    throw Error('Give the reward a name of 1–42 characters.');
  const { size = defaultSize(slot) } = value as Wearable;
  if (!Number.isFinite(size) || size < 1 || size > 12) throw Error('Set the longest side of the reward to 1–12 texels.');
  if (![0, 90, 180, 270].includes(turn)) throw Error('Turn the model by 0, 90, 180 or 270 degrees.');
  if (!Array.isArray(offset) || offset.length !== 3 || !offset.every((n) => Number.isFinite(n) && Math.abs(n) <= 6))
    throw Error('Reward offset needs three numbers within ±6 texels.');
  const fit: Wearable = { slot, asset, ...(hair ? { hair } : {}), ...(name ? { name: name.trim() } : {}), size, offset: [...offset], turn };
  fittedReward(fit, packs);
  return fit;
}

type Box = { local: Box3; pose: Matrix4; color: string; glow: boolean };
type Source = { stamp: string; boxes: Box[]; fit?: string; baked?: CosmeticModel };
const cache = new WeakMap<PackModel | PackAsset, Source>();

function boxes(data: Block[], finish: Finish, pose: Matrix4) {
  const palette = materials(finish);
  return data.map(([x, y, z, w, h, d, paint]) => ({
    local: new Box3(new Vector3(x, y, z), new Vector3(x + w, y + h, z + d)),
    pose,
    color: hexColor(paintColor(finish, paint)),
    glow: !paint.startsWith('#') && palette[paint as keyof typeof palette] === 'glowstone',
  }));
}

/** Keep the original in the pack. Only a static copy of this fit goes in
 * game metadata, so another game never has to load the creator's files. */
function source(file: PackModel | PackAsset, finish?: Finish): Source {
  const current = cache.get(file);
  const stamp = 'glb' in file ? file.glb : finish + JSON.stringify(file.boxes);
  if (current?.stamp === stamp) return current;
  let list: Box[];
  if ('glb' in file) {
    const rig = editableRig(file.glb);
    if (!rig)
      throw Error(
        'For an imported GLB, choose Voxel copy in Asset packs or use preview_voxel_copy over MCP. Fit the new design here. The original stays unchanged.',
      );
    const frames = matrices(withClip(rig, null), 0);
    const scale = 1 / rig.design.unit;
    list = rig.design.parts.flatMap((part, i) => {
      const [x, y, z] = part.pivot;
      const pose = frames[i].scale(new Vector3(scale, scale, scale)).multiply(new Matrix4().makeTranslation(-x, -y, -z));
      return boxes(part.boxes, rig.design.finish, pose);
    });
  } else list = boxes(file.boxes, finish!, new Matrix4());
  const result = { stamp, boxes: list };
  cache.set(file, result);
  return result;
}

export function fittedReward(fit: Wearable, packs: readonly AssetPack[]) {
  const file = findModel(packs, fit.asset);
  const { asset, finish } = file ? { asset: file, finish: undefined } : resolveAsset(packs, fit.asset);
  const src = source(asset, finish);
  const key = JSON.stringify([fit.slot, fit.size, fit.offset, fit.turn]);
  if (src.fit !== key || !src.baked) {
    src.baked = bake(src.boxes, fit);
    src.fit = key;
  }
  return { slot: fit.slot, name: fit.name || asset.name, ...(fit.hair ? { hair: fit.hair } : {}), model: src.baked };
}

function bake(list: Box[], fit: Wearable): CosmeticModel {
  const yaw = new Matrix4().makeRotationY((fit.turn * Math.PI) / 180);
  const bounds = new Box3();
  const parts = list.map(({ local, pose, ...paint }) => {
    const matrix = yaw.clone().multiply(pose);
    bounds.union(local.clone().applyMatrix4(matrix));
    return { local, matrix, ...paint };
  });
  const extent = bounds.getSize(new Vector3());
  const factor = (fit.size * PROP_GRID) / Math.max(extent.x, extent.y, extent.z);
  if (!(factor > 0 && Number.isFinite(factor))) throw Error('The reward has no visible geometry.');
  const pivot = bounds.getCenter(new Vector3());
  const offset = new Vector3(...fit.offset);
  if (fit.slot === 'hat') {
    pivot.y = bounds.min.y;
    offset.y -= 0.25;
  } else {
    pivot.z = bounds.min.z;
    offset.y -= 3.65;
    offset.z -= 0.25;
  }
  const mount = new Matrix4()
    .makeScale(factor, factor, factor)
    .setPosition(offset.multiplyScalar(PROP_GRID).addScaledVector(pivot, -factor));
  const result: CosmeticModel = { boxes: [] };
  const limit = 'This wearable is too detailed to carry into every game. Use a smaller size or simplify the model.';
  let budget = 1048576;
  const point = new Vector3();
  for (const { local, matrix, color, glow } of parts) {
    matrix.premultiply(mount);
    const region = local.clone().applyMatrix4(matrix);
    const lo = region.min.round(),
      hi = region.max.round().max(lo.clone().addScalar(1));
    const add = (from: Vector3, to: Vector3) => {
      result.boxes.push({
        from: from.divideScalar(PROP_GRID).toArray(),
        to: to.divideScalar(PROP_GRID).toArray(),
        color,
        round: 0,
        ...(glow ? { glow: true } : {}),
      });
      if (result.boxes.length > 256) throw Error(limit);
    };
    // Preserve the original overlapping paint order. Straight blocks stay
    // single boxes, even when turned in ninety-degree increments.
    const scale = matrix.getMaxScaleOnAxis();
    if (matrix.elements.every((v, i) => i >= 12 || i % 4 === 3 || Math.abs(v) < 1e-8 || Math.abs(Math.abs(v) - scale) < 1e-8)) {
      add(lo, hi);
      continue;
    }
    budget -= (hi.x - lo.x) * (hi.y - lo.y) * (hi.z - lo.z);
    if (budget < 0) throw Error(limit);
    const inverse = matrix.invert();
    const cells = new Set<number>();
    for (let z = lo.z; z < hi.z; z++)
      for (let y = lo.y; y < hi.y; y++)
        for (let x = lo.x; x < hi.x; x++)
          if (local.containsPoint(point.set(x + 0.5, y + 0.5, z + 0.5).applyMatrix4(inverse))) cells.add(gridCell(x, y, z));
    if (!cells.size) {
      const center = lo.add(hi).multiplyScalar(0.5).floor();
      add(center, center.clone().addScalar(1));
    } else for (const [x, y, z, w, h, d] of packCells(cells, 'base')) add(new Vector3(x, y, z), new Vector3(x + w, y + h, z + d));
  }
  if (!fitsProp(result)) throw Error(limit);
  return result;
}
