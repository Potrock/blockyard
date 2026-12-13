import type { AssetPack, PackAsset, PackModel } from './asset-pack';
import { readGlb } from './pack-glb';
import { shape, type Piece } from './geometry';
import { finishes, materials, type Finish } from './materials';

export function findModel(packs: readonly AssetPack[], key: string) {
  if (typeof key !== 'string' || !key.includes('/') || key.includes(' ')) return;
  const [pack, id, extra] = key.split('/');
  if (extra !== undefined) return;
  return packs.find((p) => p.id === pack)?.models?.find((m) => m.id === id);
}

// UI edits and linked copies can validate the same model many times.
const names = new WeakMap<PackModel,{data:string, clips:readonly string[]}>();
export function modelClips(file:PackModel): readonly string[]{
  const cached=names.get(file);
  if(cached && cached.data===file.glb) return cached.clips;
  const clips=Object.freeze(readGlb(file.glb).animations);
  names.set(file,{data:file.glb,clips});
  return clips;
}

/** A stable scene key pins a finish even if the creator later changes the pack default. */
export function resolveAsset(packs: readonly AssetPack[], key: string) {
  const match = typeof key === 'string' && /^([a-z][a-z0-9-]{0,31})\/([a-z][a-z0-9-]{0,31}) ([A-Za-z]+)$/.exec(key);
  if (!match || !Object.hasOwn(finishes, match[3]))
    throw Error(
      'Unknown asset ' +
        String(key).slice(0, 80) +
        '. Use a library key, "pack-id/model-id" for an installed GLB or "pack-id/asset-id Finish" for a voxel prop.',
    );
  const asset = packs.find((p) => p.id === match[1])?.assets.find((a) => a.id === match[2]);
  if (!asset) throw Error('Missing ' + key + '. Install the pack or remove the placement first.');
  return { asset, finish: match[3] as Finish };
}

export function packModel(asset: PackAsset, finish: Finish) {
  const palette = materials(finish);
  return shape(
    asset.boxes.map(([x, y, z, w, h, d, role]): Piece => [x, y, z, w, h, d, palette[role]]),
    1 / asset.unit,
  );
}
