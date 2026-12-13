import { pngImage } from './png';
import { inspectAsset, swatches } from '../api/asset-guide';
import { packModel, type AssetPack } from '../api/asset-pack';
import { readGlb } from '../api/pack-glb';
import { renderAsset } from '../api/asset-preview';
import type { Finish } from '../api/materials';
import { packedPrefabs } from '../api/prefab';
import { prefabPreview } from './prefab-preview';
import { editableRig } from '../studio/model/glb';
import { withClip } from '../studio/model/rig';
import { modelSheet } from './model-sheet';

export function assetSheet(
  pack: AssetPack,
  finish: Finish = pack.finish,
  view: 'iso' | 'front' | 'back' = 'iso',
  pixels?: number,
  prefab?: string,
) {
  const models = pack.models?.map((m) => ({
    id: m.id, name: m.name, key: pack.id + '/' + m.id, ...readGlb(m.glb), ...(m.handFit ? { handFit: m.handFit } : {}),
  })) ?? [];
  const definitions = pack.prefabs ?? [];
  const prefabs = packedPrefabs(pack);
  const selected = prefab ?? (!pack.assets.length ? definitions[0]?.id : undefined);
  if (selected) {
    const { assets: usedAssets, ...info } = prefabPreview({ definitions, instances: [] }, selected, [pack], true, pixels);
    return {
      id: pack.id,
      name: pack.name,
      models,
      prefabs,
      selected,
      usedAssets,
      assets: [],
      ...info,
      image: 'image' in info ? info.image : undefined,
    };
  }
  if (!pack.assets.length) {
    for (const model of pack.models ?? []) {
      const rig = editableRig(model.glb);
      if (rig)
        return {
          id: pack.id,
          name: pack.name,
          models,
          assets: [],
          illustrated: model.id,
          image: modelSheet(withClip(rig, model.animation ?? null), view, 0).image,
        };
    }
    return {
      id: pack.id,
      name: pack.name,
      models,
      assets: [],
      image: undefined,
      preview: 'Open the original models in Studio for a 3D preview.',
    };
  }
  const columns = Math.min(4, pack.assets.length),
    rows = Math.ceil(pack.assets.length / columns);
  const cell = pixels ?? (pack.assets.length === 1 ? 352 : 232);
  const width = cell * columns,
    height = cell * rows;
  const stride = width * 4 + 1;
  const image = Buffer.alloc(stride * height);
  const assets = pack.assets.map((asset, n) => {
    const x = n % columns,
      y = Math.floor(n / columns);
    const rgba = renderAsset(packModel(asset, finish), cell, cell, view);
    for (let j = 0; j < cell; j++) {
      const start = (y * cell + j) * stride + x * cell * 4 + 1;
      image.set(rgba.subarray(j * cell * 4, (j + 1) * cell * 4), start);
    }
    return { key: pack.id + '/' + asset.id + ' ' + finish, ...inspectAsset(asset, finish) };
  });
  return {
    id: pack.id,
    name: pack.name,
    models,
    ...(prefabs.length ? { prefabs } : {}),
    finish,
    view,
    roles: swatches(finish),
    columns,
    rows,
    assets,
    image: pngImage(width, height, image),
  };
}
