import { readGlb } from './pack-glb';
import { readHandFit, type HandFit } from './hand-prop';
import { mapPrefabAssets, readPrefabs, type Prefab } from './prefab';
import { packModel } from './pack-model';
export { packModel, findModel, resolveAsset } from './pack-model';
import { finishes, materials, type MaterialRole, type Finish } from './materials';

/** Integer grid, lower corner first. The front of the object faces +Z. */
export type AssetBox = [x: number, y: number, z: number, width: number, height: number, depth: number, material: MaterialRole];
export interface PackAsset {
  id: string;
  name: string;
  /** Grid cells per metre, so an 8-cell crate at unit 8 is one metre tall. */
  unit: 4 | 8 | 16 | 32;
  boxes: AssetBox[];
  handFit?: HandFit;
}

/** Original binary glTF. No palette, geometry or material conversion. */
export interface PackModel {
  id: string;
  name: string;
  glb: string;
  animation?: string;
  handFit?: HandFit;
}

export interface AssetPack {
  version: 1;
  id: string;
  name: string;
  finish: Finish;
  assets: PackAsset[];
  models?: PackModel[];
  /** Inert definitions. A creator must import and place one in the scene to
   * enable its components, actor routines and event graph. */
  prefabs?: Prefab[];
}

export const packLimits = {
  assets: 16,
  boxes: 96,
  axis: 64,
  volume: 65536,
  packsPerProject: 8,
  assetsPerProject: 64,
  modelBytes: 8 * 1024 * 1024,
};
const roles = materials('Orchard');

function fields(input: unknown, path: string, names: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error(path + ' must be an object.');
  for (const name of Object.keys(input)) {
    if (!names.includes(name)) throw Error(path + '.' + name.slice(0, 60) + ' is unknown. Use ' + names.join(', ') + '.');
  }
  return input as Record<string, unknown>;
}

function identity(input: Record<string, unknown>, path: string) {
  const { id, name } = input;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(id))
    throw Error(path + '.id must start with a lowercase letter. Use up to 32 lowercase letters, digits or hyphens.');
  if (typeof name !== 'string' || !name.trim() || name.length > 48 || /[\u0000-\u001f]/.test(name))
    throw Error(path + '.name must be a single line of 1–48 characters.');
  return { id, name: name.trim() };
}

function box(input: unknown, path: string): AssetBox {
  if (!Array.isArray(input) || input.length !== 7) throw Error(path + ' must be [x, y, z, width, height, depth, material].');
  for (let i = 0; i < 3; i++) {
    const start = input[i],
      extent = input[i + 3];
    if (!Number.isInteger(start) || !Number.isInteger(extent) || start < 0 || extent < 1 || start + extent > packLimits.axis)
      throw Error(path + ' on ' + 'XYZ'[i] + ' needs integer coordinates from 0 and a positive size ending by 64.');
  }
  if (typeof input[6] !== 'string' || !Object.hasOwn(roles, input[6]))
    throw Error(path + '[6] must be a material role. Choose ' + Object.keys(roles).join(', ') + '.');
  return input.slice() as AssetBox;
}

/** Parse portable data. The same checks apply to MCP, imported files, source generation and saves. */
export function readAssetPack(input: unknown): AssetPack {
  const raw = fields(input, 'pack', ['version', 'id', 'name', 'finish', 'assets', 'models', 'prefabs']);
  if (raw.version !== undefined && raw.version !== 1) throw Error('Expected pack.version 1.');
  const finish = raw.finish === undefined ? 'Orchard' : raw.finish;
  if (typeof finish !== 'string' || !Object.hasOwn(finishes, finish))
    throw Error('Choose a pack.finish from ' + Object.keys(finishes).join(', ') + '.');
  const recipes = raw.assets === undefined ? [] : raw.assets,
    files = raw.models === undefined ? [] : raw.models;
  const definitions = raw.prefabs === undefined ? [] : raw.prefabs;
  if (!Array.isArray(definitions)) throw Error('pack.prefabs must be an array of definitions.');
  if (
    !Array.isArray(recipes) ||
    !Array.isArray(files) ||
    !(recipes.length + files.length + definitions.length) ||
    recipes.length + files.length > packLimits.assets
  )
    throw Error('Add an asset, model or prefab. Use up to 16 assets and models in total.');
  const ids = new Set<string>();
  const assets = recipes.map((value, i): PackAsset => {
    const path = `pack.assets[${i}]`;
    const data = fields(value, path, ['id', 'name', 'unit', 'boxes', 'handFit']);
    const { id, name } = identity(data, path);
    if (ids.has(id)) throw Error(path + '.id repeats ' + id + '. Each asset needs its own ID.');
    ids.add(id);
    const unit = data.unit;
    if (unit !== 4 && unit !== 8 && unit !== 16 && unit !== 32) throw Error(path + '.unit must be 4, 8, 16 or 32 cells per metre.');
    if (!Array.isArray(data.boxes) || !data.boxes.length || data.boxes.length > packLimits.boxes) throw Error(path + ' needs 1–96 boxes.');
    const boxes = data.boxes.map((b, j) => box(b, `${path}.boxes[${j}]`));
    const asset: PackAsset = { id, name, unit, boxes };
    if (data.handFit !== undefined) asset.handFit = readHandFit(data.handFit, path + '.handFit');
    try {
      const { w, h, d } = packModel(asset, finish as Finish);
      if (w * h * d > packLimits.volume) throw Error('The bounding box exceeds 65,536 cells. Reduce unit and scale the coordinates down.');
    } catch (error) {
      throw Error(path + ' (' + id + ') ' + (error as Error).message);
    }
    return asset;
  });
  let bytes = 0;
  const models = files.map((value, i): PackModel => {
    const path = `pack.models[${i}]`;
    const data = fields(value, path, ['id', 'name', 'glb', 'animation', 'handFit']);
    const { id, name } = identity(data, path);
    if (ids.has(id)) throw Error(path + '.id repeats ' + id + '. Each asset needs its own ID.');
    ids.add(id);
    const { glb, animation } = data;
    if (typeof glb !== 'string') throw Error(path + '.glb must contain the base64 file data.');
    try {
      const info = readGlb(glb);
      bytes += info.bytes;
      if (bytes > packLimits.modelBytes) throw Error('Use up to 8 MiB of GLB files per pack.');
      if (animation !== undefined && (typeof animation !== 'string' || !info.animations.includes(animation)))
        throw Error('Unknown animation. Available clips: ' + (info.animations.join(', ') || 'none'));
    } catch (e) {
      throw Error(path + ' ' + (e as Error).message);
    }
    const model = { id, name, glb, ...(typeof animation === 'string' ? { animation } : {}) };
    return data.handFit === undefined ? model : { ...model, handFit: readHandFit(data.handFit, path + '.handFit') };
  });
  const pack: AssetPack = { version: 1, ...identity(raw, 'pack'), finish: finish as Finish, assets, ...(models.length ? { models } : {}) };
  // Only the built-in catalogue and this pack can resolve dependencies.
  if (definitions.length) pack.prefabs = readPrefabs({ definitions }, [pack]).definitions;
  return pack;
}

/** Change one pack default without touching the geometry, active project
 * or the source object (which may also be installed in another scene). */
export function withHandFit(pack: AssetPack, id: string, fit: unknown): AssetPack {
  const change = <T extends PackAsset | PackModel>(item: T) => {
    if (item.id !== id) return item;
    const next = { ...item };
    if (fit === null) delete next.handFit;
    else next.handFit = readHandFit(fit);
    return next;
  };
  if (pack.assets.some(a => a.id === id)) return { ...pack, assets: pack.assets.map(change) };
  if (pack.models?.some(m => m.id === id)) return { ...pack, models: pack.models.map(change) };
  throw Error('No such model or voxel asset in this pack.');
}

/** Acquiring a listing under a local alias must keep its nested placements
 * pointing to its own models. Part IDs and logic links stay local. */
export function renameAssetPack(pack: AssetPack, id: string): AssetPack {
  if (id === pack.id) return pack;
  const prefix = pack.id + '/';
  const prefabs = pack.prefabs?.map((def) => mapPrefabAssets(def, (key) => key.startsWith(prefix) ? id + key.slice(pack.id.length) : key));
  return readAssetPack({ ...pack, id, prefabs });
}

export function readAssetPacks(input: unknown): AssetPack[] {
  if (!Array.isArray(input) || input.length > packLimits.packsPerProject) throw Error('Up to 8 packs per project.');
  const ids = new Set<string>();
  let total = 0,
    bytes = 0;
  return input.map((value) => {
    const pack = readAssetPack(value);
    if (ids.has(pack.id)) throw Error('Duplicate project pack ' + pack.id);
    ids.add(pack.id);
    total += pack.assets.length + (pack.models?.length ?? 0);
    for (const model of pack.models ?? []) bytes += Math.floor((model.glb.replace(/=+$/, '').length * 3) / 4);
    if (bytes > packLimits.modelBytes) throw Error('Up to 8 MiB of original models per Studio scene.');
    if (total > packLimits.assetsPerProject) throw Error('Up to 64 custom assets per project.');
    return pack;
  });
}
