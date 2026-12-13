import type { AssetPack, PackAsset } from '../../api/asset-pack';
import type { Finish } from '../../api/materials';
import type { CharacterLook } from '../../character/look';

export type SizeView = 'front' | 'back' | 'iso' | 'side';
export type SizeOptions = { view?: SizeView; scale?: number; image?: boolean };
export type SizeJob = SizeOptions & { kind: 'size'; source: SizeSource; look: CharacterLook };
export type SizeSource = { name: string; key: string } & ({ glb: string } | { recipe: PackAsset; finish: Finish });

/** Resolve one local ID before crossing the worker boundary. No unrelated
 * designs, private models or user account data are needed by the renderer. */
export function sizeSource(pack: AssetPack, id: string, finish = pack.finish): SizeSource {
  const key = pack.id + '/' + id;
  const model = pack.models?.find((item) => item.id === id);
  if (model) return { name: model.name, key, glb: model.glb };
  const recipe = pack.assets.find((item) => item.id === id);
  if (!recipe) throw Error('Choose the local ID of a model or voxel asset in this pack.');
  return { name: recipe.name, key: key + ' ' + finish, recipe, finish };
}
