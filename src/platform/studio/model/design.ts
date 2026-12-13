import type { PackAsset } from '../../api/asset-pack';
import { colors, finishes, materials, type Finish, type MaterialRole } from '../../api/materials';

export type XYZ = [x: number, y: number, z: number];
export type Paint = MaterialRole | `#${string}`;
export type Block = [x: number, y: number, z: number, width: number, height: number, depth: number, paint: Paint];
export type Pose = { at: number; rotate?: XYZ; move?: XYZ };
export interface MotionClip {
  name: string;
  duration: number;
  tracks: { part: string; keys: Pose[] }[];
}
export const loop = 'Loop';
export interface Part {
  id: string;
  parent?: string;
  /** Pivot in the same unposed grid as the boxes, even for a child. */
  pivot: XYZ;
  /** Rest angle, XYZ degrees. Animation adds to this in local space. */
  rotate?: XYZ;
  boxes: Block[];
  keys?: Pose[];
}
export interface Design {
  version: 1;
  id: string;
  name: string;
  unit: 4 | 8 | 16 | 32 | 64;
  finish: Finish;
  duration: number;
  parts: Part[];
  /** Additional independent timelines. The original Loop uses parts[].keys. */
  clips?: MotionClip[];
}
export const limits = { parts: 32, boxes: 256, keys: 256, clips: 10, triangles: 24000, axis: 128, seconds: 30 };

export function timeline(design: Design, name: string): MotionClip {
  if (name === loop)
    return {
      name,
      duration: design.duration,
      tracks: design.parts.flatMap((p) => (p.keys?.length ? [{ part: p.id, keys: p.keys }] : [])),
    };
  const clip = design.clips?.find((c) => c.name === name);
  if (!clip) throw Error('Unknown animation clip ' + name.slice(0, 48) + '.');
  return clip;
}

/** An empty timeline can be edited but has no channels to write into a GLB. */
export function animationNames(design: Design) {
  const names = design.parts.some((p) => p.keys?.length) ? [loop] : [];
  for (const clip of design.clips ?? []) if (clip.tracks.length) names.push(clip.name);
  return names;
}
export const axes = ['X', 'Y', 'Z'] as const;
export const origin: XYZ = [0, 0, 0];
export const roles = Object.keys(materials('Orchard')) as MaterialRole[];
export const paintColor = (finish: Finish, paint: Paint): number =>
  paint[0] === '#' ? Number.parseInt(paint.slice(1), 16) : colors[materials(finish)[paint as MaterialRole]];
export const hexColor = (n: number) => ('#' + n.toString(16).padStart(6, '0')) as Paint;

function fields(raw: unknown, path: string, allowed: string[]) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error(path + ' must be an object.');
  for (const k of Object.keys(raw))
    if (!allowed.includes(k)) throw Error('Unknown ' + path + '.' + k.slice(0, 64) + '. Use ' + allowed.join(', ') + '.');
  return raw as Record<string, unknown>;
}
function identifier(value: unknown, path: string) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(value))
    throw Error(path + ' needs 1–32 lowercase letters, digits or dashes. Start with a letter.');
  return value;
}
function vec(raw: unknown, path: string, bound = 128): XYZ {
  if (!Array.isArray(raw) || raw.length !== 3 || !raw.every((n) => Number.isFinite(n) && Math.abs(n) <= bound))
    throw Error(path + ' needs [x, y, z] with each value between −' + bound + ' and ' + bound + '.');
  // JSON encodes -0 as 0. Use the same value in the binary keyframes so
  // re-exporting the embedded source produces exactly the original GLB.
  return raw.map((n) => (n === 0 ? 0 : n)) as XYZ;
}

/** Validate portable JSON before a mesher, renderer or animation player sees it.
 * Arbitrary GLB uploads use the normal import path and do not need this format. */
export function readDesign(raw: unknown): Design {
  const data = fields(raw, 'model', ['version', 'id', 'name', 'unit', 'finish', 'duration', 'parts', 'clips']);
  const { version, name, unit = 16, finish = 'Orchard', duration = 2 } = data;
  if (version !== undefined && version !== 1) throw Error('Expected model version 1.');
  const id = identifier(data.id, 'model.id');
  if (typeof name !== 'string' || !name.trim() || name.length > 48 || /[\x00-\x1f]/.test(name))
    throw Error('Use a single-line model name of 1–48 characters.');
  if (unit !== 4 && unit !== 8 && unit !== 16 && unit !== 32 && unit !== 64) throw Error('Choose 4, 8, 16, 32 or 64 cells per metre.');
  if (typeof finish !== 'string' || !Object.hasOwn(finishes, finish))
    throw Error('Choose a finish from ' + Object.keys(finishes).join(', ') + '.');
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0.2 || duration > limits.seconds)
    throw Error('Choose a loop duration of 0.2 to 30 seconds.');
  if (!Array.isArray(data.parts) || !data.parts.length || data.parts.length > limits.parts) throw Error('Create 1–32 parts.');
  const ids = new Set<string>();
  let n = 0,
    k = 0,
    cost = 0;
  function readKeys(raw: unknown, path: string, end: number): Pose[] {
    if (!Array.isArray(raw) || (k += raw.length) > limits.keys) throw Error('Use up to ' + limits.keys + ' keys across the model.');
    let prev = -1;
    return raw.map((frame, j): Pose => {
      const label = path + '[' + j + ']';
      const { at, move, rotate } = fields(frame, label, ['at', 'move', 'rotate']);
      if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > end || Math.fround(at) <= prev)
        throw Error(label + '.at needs a unique time in increasing order from 0 to ' + end + ' seconds.');
      prev = Math.fround(at);
      if (at > 0 && at < end && (prev === 0 || prev === Math.fround(end))) throw Error('Leave space between the end keys.');
      return {
        at: at === 0 ? 0 : at,
        ...(move !== undefined ? { move: vec(move, label + '.move') } : {}),
        ...(rotate !== undefined ? { rotate: vec(rotate, label + '.rotate', 3600) } : {}),
      };
    });
  }
  const parts = data.parts.map((value, i): Part => {
    const path = 'parts[' + i + ']';
    const p = fields(value, path, ['id', 'parent', 'pivot', 'rotate', 'boxes', 'keys']);
    const id = identifier(p.id, path + '.id');
    if (ids.has(id)) throw Error('Duplicate part ' + id + '.');
    ids.add(id);
    const parent = p.parent === undefined ? undefined : identifier(p.parent, path + '.parent');
    const pivot = vec(p.pivot === undefined ? origin : p.pivot, id + '.pivot');
    const rotate = p.rotate === undefined ? undefined : vec(p.rotate, id + '.rotate', 3600);
    if (!Array.isArray(p.boxes) || !p.boxes.length) throw Error(id + ' needs at least one box.');
    if ((n += p.boxes.length) > limits.boxes) throw Error('Use at most ' + limits.boxes + ' boxes across all parts.');
    const cuts = [new Set<number>(), new Set<number>(), new Set<number>()];
    const boxes = p.boxes.map((b, j): Block => {
      const label = id + '.boxes[' + j + ']';
      if (!Array.isArray(b) || b.length !== 7) throw Error(label + ' needs [x,y,z,width,height,depth,paint].');
      for (let a = 0; a < 3; a++) {
        if (!Number.isInteger(b[a]) || !Number.isInteger(b[a + 3]) || b[a + 3] < 1 || b[a] < -limits.axis || b[a] + b[a + 3] > limits.axis)
          throw Error(label + ' on ' + axes[a] + ' needs a positive whole size with both ends between −128 and 128.');
        cuts[a].add(b[a]);
        cuts[a].add(b[a] + b[a + 3]);
      }
      const paint = b[6];
      if (typeof paint !== 'string' || (!roles.includes(paint as MaterialRole) && !/^#[0-9A-Fa-f]{6}$/.test(paint)))
        throw Error(label + ' needs a six-digit hex colour or a role from ' + roles.join(', ') + '.');
      return b.map((v) => (v === 0 ? 0 : v)) as Block;
    });
    // Bound compressed cells before allocating any geometry, including rejected previews.
    cost += cuts.reduce((a, s) => a * (s.size + 1), 1);
    if (cost > 250000) throw Error('Too many unique box edges. Align nearby faces or split the part into smaller parts.');
    const keys = p.keys === undefined ? undefined : readKeys(p.keys, id + '.keys', duration);
    return { id, ...(parent ? { parent } : {}), pivot, ...(rotate ? { rotate } : {}), boxes, ...(keys?.length ? { keys } : {}) };
  });
  const byId = new Map(parts.map((p) => [p.id, p]));
  for (const part of parts) {
    let up = part;
    for (let i = 0; up.parent; i++) {
      if (i >= parts.length) throw Error('Circular part hierarchy at ' + part.id + '.');
      const parent = byId.get(up.parent);
      if (!parent) throw Error('Missing parent ' + up.parent + ' for ' + up.id + '.');
      up = parent;
    }
  }
  const names = new Set([loop.toLowerCase()]);
  const extra = data.clips === undefined ? [] : data.clips;
  if (!Array.isArray(extra) || extra.length > limits.clips) throw Error('Use up to ' + limits.clips + ' named clips besides Loop.');
  const clips = extra.map((raw, i): MotionClip => {
    const path = 'clips[' + i + ']';
    const { name, duration, tracks } = fields(raw, path, ['name', 'duration', 'tracks']);
    if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9 _-]{0,31}$/.test(name) || name.endsWith(' '))
      throw Error(path + '.name needs 1–32 letters, digits, spaces, underscores or dashes. Start with a letter.');
    if (names.has(name.toLowerCase())) throw Error('Duplicate animation clip ' + name + '. Loop is reserved for the main timeline.');
    names.add(name.toLowerCase());
    if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0.2 || duration > limits.seconds)
      throw Error(name + ' needs a duration of 0.2 to 30 seconds.');
    if (!Array.isArray(tracks) || tracks.length > parts.length) throw Error(name + ' needs a tracks array with up to one track per part.');
    const seen = new Set<string>();
    const output: MotionClip = { name, duration, tracks: [] };
    for (const value of tracks) {
      const track = fields(value, name + ' track', ['part', 'keys']);
      const part = identifier(track.part, name + ' track.part');
      if (!ids.has(part)) throw Error(name + ' refers to missing part ' + part + '.');
      if (seen.has(part)) throw Error('Duplicate track for ' + part + ' in ' + name + '.');
      seen.add(part);
      const keys = readKeys(track.keys, name + '.' + part + '.keys', duration);
      if (keys.length) output.tracks.push({ part, keys });
    }
    return output;
  });
  return { version: 1, id, name: name.trim(), unit, finish: finish as Finish, duration, parts, ...(clips.length ? { clips } : {}) };
}

/** A recipe remains intact in its original pack. This copy can use new colours, pivots and motion. */
export function designFromAsset(asset: PackAsset, finish: Finish): Design {
  const size = axes.map((_, i) => Math.max(...asset.boxes.map((b) => Number(b[i]) + Number(b[i + 3]))));
  const x = Math.floor(size[0] / 2),
    z = Math.floor(size[2] / 2);
  return readDesign({
    id: asset.id.slice(0, 26) + '-model',
    name: asset.name,
    unit: asset.unit,
    finish,
    parts: [
      {
        id: 'body',
        pivot: [0, 0, 0],
        boxes: asset.boxes.map(([a, b, c, w, h, d, m]) => [a - x, b, c - z, w, h, d, m]),
      },
    ],
  });
}
