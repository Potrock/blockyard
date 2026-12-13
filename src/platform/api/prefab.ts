import { readScene, sceneLimit, isActor, type SceneObject } from './scene';
import { hasBranch, logicLimits, readLogic, type LogicGraph, type LogicNode } from './logic';
import type { AssetPack } from './asset-pack';

export type Placement = Pick<SceneObject, 'x' | 'y' | 'z' | 'yaw' | 'scale'>;
/** A child uses the parent's local space. Root instances use world space. */
export interface PrefabInstance extends Placement {
  id: string;
  prefab: string;
  /** Offset plate, latch and open channels together. Wraps after 30. */
  channelOffset?: number;
}
export type PrefabPart = SceneObject | PrefabInstance;
export type Prefab = { id: string; name: string; parts: PrefabPart[]; logic?: LogicGraph };
export type Prefabs = { definitions: Prefab[]; instances: PrefabInstance[] };
export type PrefabGroup = { instance: PrefabInstance; objects: SceneObject[]; nodes: LogicNode[] };

/** Dependencies include things players can carry even if they never appear on the ground. */
export function prefabAssets(d: Prefab): string[] {
  return [
    ...d.parts.flatMap((p) => 'asset' in p ? [p.asset] : []),
    ...(d.logic?.nodes.flatMap((n) => n.type === 'carry' ? [n.prop.asset] : []) ?? []),
  ];
}

export function mapPrefabAssets(d: Prefab, rename: (key: string) => string): Prefab {
  const parts = d.parts.map((p) => 'asset' in p ? { ...p, asset: rename(p.asset) } : p);
  if (!d.logic) return { ...d, parts };
  const nodes = d.logic.nodes.map((n) => n.type === 'carry' ? { ...n, prop: { ...n.prop, asset: rename(n.prop.asset) } } : n);
  return { ...d, parts, logic: { ...d.logic, nodes } };
}
export const prefabLimits = { definitions: 32, depth: 6, parts: 256, rules: 256 };
export const emptyPrefabs = (): Prefabs => ({ definitions: [], instances: [] });
const fields = ['id', 'x', 'y', 'z', 'yaw', 'scale'];
const objectFields = [...fields, 'asset', 'components', 'actor'];
const instanceFields = [...fields, 'prefab', 'channelOffset'];
const id = (v: unknown) => {
  if (typeof v !== 'string' || !/^[\w-]{1,40}$/.test(v))
    throw Error('Choose a prefab ID with 1–40 letters, digits, underscores or hyphens.');
  return v;
};
function record(raw: unknown, keys: readonly string[], context: string) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Expected ' + context + '.');
  for (const k of Object.keys(raw)) if (!keys.includes(k)) throw Error('Unknown ' + context + ' field ' + k.slice(0, 48) + '.');
  return raw as Record<string, unknown>;
}
function range(v: unknown, min: number, max: number, key: string) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw Error(key + ' must be from ' + min + ' to ' + max + '.');
  return v;
}
function array<T extends { id: string }>(raw: unknown, label: string, max: number, read: (data: unknown) => T) {
  if (!Array.isArray(raw) || raw.length > max) throw Error('Expected up to ' + max + ' ' + label + '.');
  const used = new Set<string>();
  return raw.map((a) => {
    const v = read(a);
    if (used.has(v.id)) throw Error('Duplicate ID ' + v.id + ' in ' + label + '.');
    used.add(v.id);
    return v;
  });
}
const fallback = (v: unknown, base: number) => (v === undefined ? base : v);
function transform(v: Record<string, unknown>, local: boolean): Placement {
  return {
    x: range(fallback(v.x, 0), -256, 256, 'X'),
    y: range(fallback(v.y, local ? 0 : 70), local ? -240 : 0, 240, 'Y'),
    z: range(fallback(v.z, 0), -256, 256, 'Z'),
    yaw: range(fallback(v.yaw, 0), -360, 360, 'Yaw'),
    scale: range(fallback(v.scale, 1), 0.25, 3, 'Scale'),
  };
}
function instance(data: unknown, local: boolean): PrefabInstance {
  const v = record(data, instanceFields, 'instance');
  const channelOffset = range(fallback(v.channelOffset, 0), 0, 29, 'Channel offset');
  if (!Number.isInteger(channelOffset)) throw Error('Use whole channel offsets.');
  return { id: id(v.id), prefab: id(v.prefab), ...transform(v, local), ...(channelOffset ? { channelOffset } : {}) };
}
function definition(data: unknown, packs: readonly AssetPack[]): Prefab {
  const v = record(data, ['id', 'name', 'parts', 'logic'], 'prefab'),
    key = id(v.id);
  const name = v.name === undefined ? key : v.name;
  if (typeof name !== 'string' || !name.trim() || name.length > 60 || /[\u0000-\u001f]/.test(name))
    throw Error('Give ' + key + ' a short display name.');
  const parts = array<PrefabPart>(v.parts, 'parts in ' + key, sceneLimit, (raw) => {
    if (raw && typeof raw === 'object' && Object.hasOwn(raw, 'prefab')) return instance(raw, true);
    const part = record(raw, objectFields, 'part');
    const p = transform(part, true);
    // Use the same asset, actor and component rules as a placed object. Local Y may be below the pivot.
    const components = part.components === undefined ? [] : part.components;
    const [o] = readScene([{ id: part.id, asset: part.asset, ...p, y: 0, components, actor: part.actor }], packs);
    return { ...o, y: p.y };
  });
  if (!parts.length) throw Error('Add at least one part to ' + key + '.');
  const logic =
    v.logic === undefined
      ? undefined
      : readLogic(
          v.logic,
          parts.filter((p): p is SceneObject => 'asset' in p),
          packs,
        );
  if (logic?.panels?.length) throw Error('Add HUD panels to the scene. A prefab can have its own event nodes.');
  return { id: key, name: name.trim(), parts, ...(logic?.nodes.length ? { logic } : {}) };
}

/** Validate the dependency graph first. A small cyclic or branching input must
 * never produce an unbounded stack or allocate an exponential number of parts. */
export function readPrefabs(raw: unknown, packs: readonly AssetPack[] = []): Prefabs {
  const input = record(raw, ['definitions', 'instances'], 'prefab library');
  let parts = 0,
    rules = 0;
  const definitions = array(input.definitions, 'prefab definitions', prefabLimits.definitions, (item) => {
    const p = definition(item, packs);
    parts += p.parts.length;
    rules += p.logic?.nodes.length ?? 0;
    if (parts > prefabLimits.parts || rules > prefabLimits.rules)
      throw Error('A prefab library can contain up to 256 parts and 256 rules.');
    return p;
  });
  const instances = array(input.instances === undefined ? [] : input.instances, 'prefab instances', sceneLimit, (item) =>
    instance(item, false),
  );
  const byId = new Map(definitions.map((p) => [p.id, p]));
  const active = new Set<string>();
  type Cost = { depth: number; objects: number; actors: number; nodes: number };
  const costs = new Map<string, Cost>();
  const check = (total: Cost) => {
    if (total.depth > prefabLimits.depth) throw Error('Use at most six levels of nested prefabs.');
    if (total.objects > sceneLimit || total.actors > 8 || total.nodes > logicLimits.nodes)
      throw Error('Expanded prefabs must fit 64 objects, 8 characters and ' + logicLimits.nodes + ' rules.');
  };
  function add(total: Cost, child: Cost) {
    total.objects += child.objects;
    total.actors += child.actors;
    total.nodes += child.nodes;
    total.depth = Math.max(total.depth, child.depth + 1);
    check(total);
  }
  function visit(key: string): Cost {
    const prev = costs.get(key);
    if (prev) return prev;
    if (active.has(key)) throw Error('Prefab cycle at ' + key + '.');
    const def = byId.get(key);
    if (!def) throw Error('Missing prefab ' + key + '. Define it first or remove its references.');
    const total = { depth: 1, objects: 0, actors: 0, nodes: def.logic?.nodes.length ?? 0 };
    active.add(key);
    for (const part of def.parts) {
      if ('asset' in part) {
        total.objects++;
        if (isActor(part)) total.actors++;
      } else add(total, visit(part.prefab));
    }
    check(total);
    active.delete(key);
    costs.set(key, total);
    return total;
  }
  for (const p of definitions) visit(p.id);
  const all = { depth: 0, objects: 0, actors: 0, nodes: 0 };
  for (const p of instances) add(all, { ...visit(p.prefab), depth: 0 });
  return { definitions, instances };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
export function composePlacement(parent: Placement, local: Placement): Placement {
  const angle = (parent.yaw * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return {
    x: round(parent.x + (local.x * c + local.z * s) * parent.scale),
    y: round(parent.y + local.y * parent.scale),
    z: round(parent.z + (local.z * c - local.x * s) * parent.scale),
    yaw: round((parent.yaw + local.yaw) % 360),
    scale: round(parent.scale * local.scale),
  };
}
const qualify = (segments: string[]) => {
  const slug = segments.join('__');
  if (slug.length <= 40 && !segments.some((s) => s.startsWith('_') || s.endsWith('_') || s.includes('__'))) return slug;
  let h = 0x811c9dc5;
  for (const c of segments.join('/')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return slug.slice(0, 31) + '_' + (h >>> 0).toString(16).padStart(8, '0');
};
/** Keep pack imports distinct from ordinary scene definitions, with the same
 * stable length bounds as placed objects and event links. */
export const prefabKey = (pack: string, id: string) => qualify([pack, id]);
const channel = (n: number, offset: number) => (offset ? ((Math.max(1, Math.round(n)) + offset - 1) % 30) + 1 : n);
function materialize(book: Prefabs, root: PrefabInstance, owners?: Map<string, string>): PrefabGroup {
  const objects: SceneObject[] = [],
    nodes: LogicNode[] = [];
  const byId = new Map(book.definitions.map((p) => [p.id, p]));
  function expand(parent: Placement, kind: string, path: string[], offset: number) {
    const def = byId.get(kind)!;
    const name = (key: string) => qualify([...path, key]);
    for (const part of def.parts) {
      const next = composePlacement(parent, part);
      if ('prefab' in part) expand(next, part.prefab, [...path, part.id], offset + (part.channelOffset ?? 0));
      else {
        const components = part.components.map((c) =>
          c.type === 'Plate' || c.type === 'Latch' ? { ...c, value: channel(c.value, offset) } : { ...c },
        );
        const id = name(part.id);
        owners?.set(id, path[1] ?? part.id);
        objects.push({ id, asset: part.asset, ...next, components, ...(part.actor ? { actor: part.actor } : {}) });
      }
    }
    for (const rule of def.logic?.nodes ?? []) {
      const n = { ...rule, id: name(rule.id) };
      if (n.next) n.next = name(n.next);
      if (hasBranch(n) && n.otherwise) n.otherwise = name(n.otherwise);
      if ('object' in n) n.object = name(n.object);
      if (n.type === 'open') n.channel = channel(n.channel, offset);
      // Copies share explicitly named game counters, but all event links are local.
      delete n.pos;
      nodes.push(n);
    }
  }
  expand(root, root.prefab, [root.id], root.channelOffset ?? 0);
  return { instance: root, objects, nodes };
}

/** Inspect local geometry at the pivot, independent of world limits and placed
 * copies. Ownership comes from the tree, even for hashed or very long IDs. */
export function inspectPrefab(raw: Prefabs, key: string, packs: readonly AssetPack[] = []) {
  const book = readPrefabs(raw, packs);
  if (!book.definitions.some((d) => d.id === key)) throw Error('Missing prefab ' + key + '.');
  const owners = new Map<string, string>();
  const group = materialize(book, { id: 'view', prefab: key, x: 0.5, y: 70.5, z: 0.5, scale: 1, yaw: 0 }, owners);
  return { ...group, owners };
}

/** Show the behaviour of the whole tree before someone chooses to use it.
 * Listing metadata omits dialogue, private model bytes and the graph itself. */
export function packedPrefabs(pack: AssetPack) {
  if (!pack.prefabs?.length) return [];
  const book = readPrefabs({ definitions: pack.prefabs }, [pack]);
  return book.definitions.map(({ id, name }) => {
    const key = prefabKey(pack.id, id);
    const { objects, nodes } = materialize(book, { id: 'sample', prefab: id, x: 0, y: 70, z: 0, yaw: 0, scale: 1 });
    const actions = new Set<string>(),
      channels = new Set<number>();
    let actors = 0;
    for (const object of objects) {
      if (isActor(object)) actors++;
      for (const c of object.components) {
        actions.add(c.type);
        if (c.type === 'Latch' || c.type === 'Plate') channels.add(c.value);
      }
    }
    for (const n of nodes) {
      actions.add(n.type);
      if (n.type === 'open') channels.add(n.channel);
      if ('scope' in n) actions.add(n.scope + ' counter');
    }
    return { id, name, key, parts: objects.length, actors, rules: nodes.length, actions: [...actions], channels: [...channels] };
  });
}

/** Compile prefabs to the ordinary scene and logic types. Generated games need
 * no template runtime and incur no per-frame transform or graph-expansion cost. */
export function expandPrefabs(input: unknown, packs: readonly AssetPack[] = []) {
  const book = readPrefabs(input, packs);
  const groups = book.instances.map((root) => materialize(book, root));
  const objects = readScene(
    groups.flatMap((g) => g.objects),
    packs,
  );
  const logic = readLogic({ nodes: groups.flatMap((g) => g.nodes) }, objects, packs);
  return { book, groups, objects, logic };
}
