import { readAssetPack, readAssetPacks, type AssetPack, type PackAsset, type PackModel } from '../api/asset-pack';
import {
  readPrefabs,
  mapPrefabAssets,
  prefabAssets,
  prefabKey,
  expandPrefabs,
  emptyPrefabs,
  type Placement,
  type Prefab,
  type PrefabInstance,
  type PrefabPart,
  type Prefabs,
  type PrefabGroup,
} from '../api/prefab';
import { readScene, type SceneObject } from '../api/scene';
import { readLogic, targets, type LogicGraph } from '../api/logic';
import type { Project } from './project';

export type SceneContent = Pick<Project, 'scene' | 'packs' | 'logic' | 'prefabs'>;
type Point = Pick<Placement, 'x' | 'y' | 'z'>;
export type RootChanges = Partial<Placement & { channelOffset: number }>;
export type PrefabEdit =
  | { op: 'import'; pack: string; prefab: string; as?: string }
  | { op: 'define'; definition: unknown; replace?: boolean }
  | { op: 'capture'; id: string; name?: string; objects: string[]; pivot?: Point; replace?: boolean; rules?: boolean }
  | { op: 'place'; instance: Partial<PrefabInstance> & { id: string; prefab: string } }
  | { op: 'update'; id: string; changes: RootChanges }
  | { op: 'duplicate'; id: string; as: string; changes?: RootChanges }
  | { op: 'remove' | 'detach' | 'delete'; id: string };

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const generatedIds = (groups: PrefabGroup[]) => new Set(groups.flatMap((g) => g.objects.map((o) => o.id)));

/** Scene, source and the editor all see expanded objects, including their stable
 * IDs. Verify the link before saving so individual edits cannot silently vanish. */
export function validateLinks(p: SceneContent) {
  const { book, groups, objects, logic } = expandPrefabs(p.prefabs ?? emptyPrefabs(), p.packs);
  const scene = new Map(p.scene.map((o) => [o.id, o]));
  for (const expected of objects) {
    const actual = scene.get(expected.id);
    if (
      !actual ||
      actual.asset !== expected.asset ||
      actual.x !== expected.x ||
      actual.y !== expected.y ||
      actual.z !== expected.z ||
      actual.yaw !== expected.yaw ||
      actual.scale !== expected.scale ||
      JSON.stringify(actual.actor) !== JSON.stringify(expected.actor) ||
      JSON.stringify(actual.components) !== JSON.stringify(expected.components)
    ) {
      const parent = groups.find((g) => g.objects.some((o) => o.id === expected.id))!;
      throw Error(
        expected.id +
          ' belongs to linked prefab ' +
          parent.instance.id +
          '. Use edit_prefabs to move or detach that instance before editing its parts.',
      );
    }
  }
  const compiled = readLogic({ nodes: [...(p.logic?.nodes ?? []), ...logic.nodes], panels: p.logic?.panels }, p.scene, p.packs ?? []);
  const owned = generatedIds(groups);
  return { book, groups, compiled, loose: p.scene.filter((o) => !owned.has(o.id)) };
}

export function linkedGroup(p: SceneContent, id?: string) {
  if (!id || !p.prefabs?.instances.length) return;
  return expandPrefabs(p.prefabs, p.packs).groups.find((g) => g.objects.some((child) => child.id === id));
}

/** A capture retains nested instances, including their own logic. Optionally
 * copy complete event chains that start at the ordinary objects in the selection. */
export function capturePrefab(p: SceneContent, op: Extract<PrefabEdit, { op: 'capture' }>): Prefab {
  const { loose, groups } = validateLinks(p);
  const ids = new Set(op.objects);
  if (!ids.size || ids.size !== op.objects.length) throw Error('Select one or more distinct objects.');
  const children = loose.filter((o) => ids.has(o.id));
  const roots = groups.filter((g) => g.objects.some((o) => ids.has(o.id))).map((g) => g.instance);
  for (const id of ids) if (!p.scene.some((o) => o.id === id)) throw Error('No scene object ' + id + '.');
  const items = [...children, ...roots];
  const axis = (k: 'x' | 'y' | 'z') => items.map((o) => o[k]);
  const center = (k: 'x' | 'z') => (Math.min(...axis(k)) + Math.max(...axis(k))) / 2;
  const origin = op.pivot ?? { x: center('x'), y: Math.min(...axis('y')), z: center('z') };
  const parts: PrefabPart[] = items.map((o) => ({ ...o, x: round(o.x - origin.x), y: round(o.y - origin.y), z: round(o.z - origin.z) }));
  let logic: LogicGraph | undefined;
  if (op.rules && p.logic) {
    const chosen = new Set(children.map((o) => o.id));
    const nodes = new Map(p.logic.nodes.map((n) => [n.id, n]));
    const keep = new Set<string>();
    function walk(id: string) {
      if (keep.has(id)) return;
      const n = nodes.get(id)!;
      if ('object' in n && !chosen.has(n.object)) throw Error('Include ' + n.object + ' for rule ' + n.id + ' or turn off Copy events.');
      keep.add(id);
      targets(n).forEach(walk);
    }
    for (const n of p.logic.nodes)
      if ((n.type === 'enter' || n.type === 'talk' || n.type === 'collect') && chosen.has(n.object)) walk(n.id);
    if (keep.size) logic = { nodes: p.logic.nodes.filter((n) => keep.has(n.id)) };
  }
  return { id: op.id, name: op.name ?? op.id, parts, ...(logic ? { logic } : {}) };
}

function assemble<T extends SceneContent>(p: T, loose: SceneObject[], input: unknown, logic = p.logic): T {
  const { book, objects, logic: extra } = expandPrefabs(input, p.packs);
  const scene = readScene([...loose, ...objects], p.packs);
  const combined = readLogic({ nodes: [...(logic?.nodes ?? []), ...extra.nodes], panels: logic?.panels }, scene, p.packs ?? []);
  // A level action must not accidentally retain an edge into a hidden template graph.
  if (logic?.nodes.length && combined.nodes.length !== logic.nodes.length) readLogic(logic, scene);
  const next = { ...p, scene, logic };
  if (book.definitions.length) next.prefabs = book;
  else delete next.prefabs;
  if (!logic?.nodes.length && !logic?.panels?.length) delete next.logic;
  return next;
}

/** Pure operations, suitable for one Studio undo step or one revision-checked MCP save. */
export function editPrefabs<T extends SceneContent>(original: T, edits: readonly PrefabEdit[]): T {
  if (!edits.length || edits.length > 32) throw Error('Use 1–32 prefab edits at a time.');
  let p = original;
  for (const edit of edits) {
    const { book, groups, loose } = validateLinks(p);
    let definitions: unknown[] = book.definitions;
    let instances: unknown[] = book.instances;
    let logic = p.logic;
    switch (edit.op) {
      case 'import': {
        const pack = p.packs?.find((item) => item.id === edit.pack);
        if (!pack?.prefabs?.length) throw Error('Install a pack that includes prefabs before importing one.');
        const tree = definitionTree({ definitions: pack.prefabs, instances: [] }, edit.prefab);
        const root = edit.as ?? prefabKey(pack.id, edit.prefab);
        const local = (id: string) => (id === edit.prefab ? root : prefabKey(root, id));
        const copied = tree.map((def) => ({
          ...def,
          id: local(def.id),
          parts: def.parts.map((part) => ('prefab' in part ? { ...part, prefab: local(part.prefab) } : part)),
        }));
        definitions = merge(book.definitions, copied, 'prefab');
        break;
      }
      case 'capture':
      case 'define': {
        const def = edit.op === 'capture' ? capturePrefab(p, edit) : edit.definition;
        const key = (def as { id?: unknown })?.id;
        const found = book.definitions.find((d) => d.id === key);
        if (found && !edit.replace) throw Error('Prefab ' + found.id + ' already exists. Set replace to update its linked instances.');
        definitions = found ? book.definitions.map((d) => (d === found ? def : d)) : [...book.definitions, def];
        break;
      }
      case 'delete':
        if (!book.definitions.some((d) => d.id === edit.id)) throw Error('No prefab named ' + edit.id + '.');
        definitions = book.definitions.filter((d) => d.id !== edit.id);
        break;
      case 'place':
        instances = [...book.instances, edit.instance];
        break;
      case 'update':
      case 'duplicate':
      case 'detach':
      case 'remove': {
        const group = groups.find((g) => g.instance.id === edit.id);
        if (!group) throw Error('No placed instance named ' + edit.id + '.');
        const root = group.instance;
        if (edit.op === 'update') instances = book.instances.map((item) => (item === root ? { ...root, ...edit.changes } : item));
        else if (edit.op === 'duplicate') instances = [...book.instances, { ...root, ...edit.changes, id: edit.as }];
        else {
          instances = book.instances.filter((r) => r !== root);
          if (edit.op === 'detach') {
            loose.push(...group.objects);
            if (group.nodes.length) logic = { ...logic, nodes: [...(logic?.nodes ?? []), ...group.nodes] };
          }
        }
        break;
      }
      default:
        throw Error('Unknown prefab edit.');
    }
    p = assemble(p, loose, { definitions, instances }, logic);
  }
  return p;
}

/** Terrain regeneration and island moves act on each pivot once. */
export function carryScene<T extends SceneContent>(p: T, move: (o: Point & { id: string }) => Point) {
  const change = <U extends Point & { id: string }>(item: U) => {
    const { x, y, z } = move(item);
    return item.x === x && item.y === y && item.z === z ? item : { ...item, x, y, z };
  };
  if (!p.prefabs?.instances.length) {
    const scene = p.scene.map(change);
    readScene(scene, p.packs);
    return { ...p, scene };
  }
  const { loose, book } = validateLinks(p);
  return assemble(p, loose.map(change), { ...book, instances: book.instances.map(change) });
}

/** Include only definitions required by this prefab. Dependencies come first. */
export function definitionTree(book: Prefabs, key: string) {
  const defs = new Map(book.definitions.map((d) => [d.id, d]));
  const used = new Set<string>(),
    order: Prefab[] = [];
  const visit = (id: string) => {
    const d = defs.get(id);
    if (!d) throw Error('Unknown prefab ' + id + '.');
    if (used.has(id)) return;
    used.add(id);
    for (const child of d.parts) if ('prefab' in child) visit(child.prefab);
    order.push(d);
  };
  visit(key);
  return order;
}

export interface PrefabFile {
  version: 1;
  root: string;
  definitions: Prefab[];
  packs: AssetPack[];
}
/** A portable file includes the reachable definitions and only the custom assets
 * they actually use. Keep the exact model, animation and material recipe. */
export function prefabFile(p: SceneContent, root: string): PrefabFile {
  const { book } = validateLinks(p);
  const definitions = definitionTree(book, root);
  const keys = new Set(definitions.flatMap(prefabAssets).map((asset) => asset.split(' ')[0]));
  const packs = (p.packs ?? []).flatMap((pack) => {
    const assets = pack.assets.filter((item) => keys.has(pack.id + '/' + item.id));
    const models = pack.models?.filter((item) => keys.has(pack.id + '/' + item.id));
    if (!assets.length && !models?.length) return [];
    return [{ version: pack.version, id: pack.id, name: pack.name, finish: pack.finish, assets, models }];
  });
  return { version: 1, root, definitions, packs };
}

export class ImportConflict extends Error {}

function merge<T extends { id: string }>(current: T[], input: T[], kind: string) {
  const list = [...current];
  for (const row of input) {
    const old = list.find((o) => o.id === row.id);
    if (old && JSON.stringify(old) !== JSON.stringify(row))
      throw new ImportConflict('A different ' + kind + ' already uses ' + row.id + '. Rename one before importing.');
    if (!old) list.push(row);
  }
  return list;
}

/** Package one selected tree, never the project. Names from different
 * installed packs can coincide, so remap keys while preserving each finish. */
export function prefabPack(p: SceneContent, root: string, id: string, name?: string): AssetPack {
  const file = prefabFile(p, root);
  const names = new Map<string, string>();
  const used = new Set<string>();
  const assets: PackAsset[] = [],
    models: PackModel[] = [];
  function copy<T extends PackAsset | PackModel>(source: string, item: T): T {
    let local = item.id;
    for (let n = 2; used.has(local); ++n) {
      const suffix = '-' + n;
      local = item.id.slice(0, 32 - suffix.length) + suffix;
    }
    used.add(local);
    names.set(source + '/' + item.id, id + '/' + local);
    return { ...item, id: local };
  }
  for (const pack of file.packs) {
    for (const asset of pack.assets) assets.push(copy(pack.id, asset));
    for (const model of pack.models ?? []) models.push(copy(pack.id, model));
  }
  const prefabs = [...file.definitions].reverse().map((def) => mapPrefabAssets(def, (asset) => {
    const key = asset.split(' ')[0];
    const alias = names.get(key);
    return alias ? alias + asset.slice(key.length) : asset;
  }));
  return readAssetPack({
    version: 1,
    id,
    name: name ?? prefabs[0].name.slice(0, 48),
    finish: file.packs[0]?.finish,
    assets,
    models,
    prefabs,
  });
}

export function importPrefab<T extends SceneContent>(p: T, raw: unknown): T {
  if (!raw || typeof raw !== 'object') throw Error('Choose a Blockyard prefab file.');
  const file = raw as PrefabFile;
  if (
    file.version !== 1 ||
    typeof file.root !== 'string' ||
    Object.keys(file).some((k) => !['version', 'root', 'definitions', 'packs'].includes(k))
  )
    throw Error('Choose a Blockyard prefab file.');
  const incoming = readAssetPacks(file.packs ?? []);
  const bundle = { scene: [], packs: incoming, prefabs: readPrefabs({ definitions: file.definitions }, incoming) };
  const part = prefabFile(bundle, file.root);
  const packs = [...(p.packs ?? [])];
  for (const pack of part.packs) {
    const i = packs.findIndex((a) => a.id === pack.id);
    if (i < 0) packs.push(pack);
    else {
      const old = packs[i];
      const models = merge(old.models ?? [], pack.models ?? [], 'model');
      packs[i] = { ...old, assets: merge(old.assets, pack.assets, 'asset'), ...(models.length ? { models } : {}) };
    }
  }
  const { loose, book } = validateLinks(p);
  const definitions = merge(book.definitions, part.definitions, 'prefab');
  return assemble({ ...p, packs: readAssetPacks(packs) }, loose, { ...book, definitions });
}
