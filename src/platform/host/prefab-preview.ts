import { inspectPrefab, type Prefabs } from '../api/prefab';
import { findModel, type AssetPack } from '../api/asset-pack';
import { assetModel, castLook } from '../api/scene';
import { colors } from '../api/materials';
import { definitionTree } from '../studio/prefabs';
import { pngImage } from './png';

import { characterVoxels, characterTailoring, VOXEL } from '../character/build';
import { PLAIN_LOOK } from '../character/look';
import { DIRS, faces, quadCorners } from '../character/voxels';
import { Color, Vector3 } from 'three';
import { editableRig } from '../studio/model/glb';
import { prefabAssets } from '../api/prefab';
import { matrices, withClip, type Rig } from '../studio/model/rig';
import { actorIdle } from '../api/actors';

type Corner = [number, number, number];
type CharacterFace = { a: Corner; b: Corner; c: Corner; color: number; normal: readonly number[]; triangle?: boolean };
const figures = new Map<string, CharacterFace[]>();
function figure(look: NonNullable<ReturnType<typeof castLook>>) {
  const key = JSON.stringify(look);
  const old = figures.get(key);
  if (old) return old;
  const full = { ...PLAIN_LOOK, ...look };
  const { vox, palette, joints } = characterVoxels(full);
  const geometry: CharacterFace[] = faces(vox, null, true).map((f) => {
    const [a, b, , c] = quadCorners(f) as Corner[];
    return { a, b, c, normal: DIRS[f.dir].n, color: palette.get(f.colour).rgb };
  });
  // Use the same distance meshes as gameplay. Garments and facial features
  // include bevels and tapered panels, which are not all parallelograms.
  for (const { part, points, colour } of characterTailoring(full, true).patches) {
    const corner = (p: Corner): Corner => [p[0] + joints[part][0], p[1] + joints[part][1], p[2] + joints[part][2]];
    const a = corner(points[0]);
    const color = palette.get(colour).rgb;
    for (let k = 2; k < points.length; k++) {
      const b = corner(points[k - 1]),
        c = corner(points[k]);
      const u = b.map((v, i) => v - a[i]),
        v = c.map((n, i) => n - a[i]);
      const x = u[1] * v[2] - u[2] * v[1],
        y = u[2] * v[0] - u[0] * v[2],
        z = u[0] * v[1] - u[1] * v[0];
      const len = Math.hypot(x, y, z) || 1;
      geometry.push({ a, b, c, color, normal: [x / len, y / len, z / len], triangle: true });
    }
  }
  if (figures.size >= 24) figures.delete(figures.keys().next().value!);
  figures.set(key, geometry);
  return geometry;
}

/** Use only regenerated triangles whose export matches the supplied bytes.
 * External models stay in the client. No glTF loader runs here. */
function* modelFaces(rig: Rig): Generator<CharacterFace> {
  const pose = matrices(rig, 0);
  const point = new Vector3(),
    color = new Color();
  for (const [n, p] of rig.parts.entries()) {
    const world = pose[n];
    const vertex = (k: number): Corner =>
      point
        .fromArray(p.positions, k * 3)
        .applyMatrix4(world)
        .toArray();
    for (let i = 0; i < p.indices.length; i += 3) {
      const a = p.indices[i],
        b = p.indices[i + 1],
        c = p.indices[i + 2];
      const normal = point
        .fromArray(p.normals, a * 3)
        .transformDirection(world)
        .toArray();
      const value = color.fromArray(p.colors, a * 3).getHex();
      yield { a: vertex(a), b: vertex(b), c: vertex(c), normal, color: value, triangle: true };
    }
  }
}

/** An orthographic depth buffer keeps interleaved, rotated parts in the right
 * order. Work is proportional to the visible shapes, never to world volume.
 * Imported GLBs are opaque to the game server. Only Studio loads their meshes. */
export function prefabPreview(book: Prefabs, id: string, packs: AssetPack[], image: boolean, size?: number) {
  const definitions = definitionTree(book, id);
  const required = [...new Set(definitions.flatMap((d) => d.parts.flatMap((p) => ('asset' in p ? [p.asset] : []))))];
  const custom: string[] = [];
  const rigs = new Map<string, Rig>();
  let budget = 52000;
  for (const key of required) {
    const file = findModel(packs, key);
    if (!file) continue;
    const rig = image && budget > 0 ? editableRig(file.glb) : undefined;
    if (!rig || (budget -= rig.triangles) < 0) custom.push(key);
    else rigs.set(key, rig);
  }
  const info = {
    dependencies: definitions.map((d) => d.id),
    assets: [...new Set(definitions.flatMap(prefabAssets))],
    ...(custom.length ? { omitted: custom, note: 'Open Studio for the original GLB meshes omitted from this thumbnail.' } : {}),
  };
  if (!image || custom.length === required.length) return info;
  const { objects } = inspectPrefab(book, id, packs);
  const width = size ? size * 2 : 896,
    height = size ? size * 2 : 688;
  const stride = width * 4 + 1,
    bytes = Buffer.alloc(stride * height);
  const zBuffer = new Float32Array(width * height).fill(-Infinity);
  const cos = Math.cos(0.62),
    sin = Math.sin(0.62),
    rise = Math.sin(0.44),
    up = Math.cos(0.44);
  type Point = { x: number; y: number; z: number };
  const faces: { p: Point; q: Point; r: Point; color: number; light: number; triangle?: boolean }[] = [];
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const cache = new Map<string, ReturnType<typeof assetModel>>();
  for (const o of objects) {
    if (custom.includes(o.asset)) continue;
    const model = rigs.get(o.asset);
    const rig = model && withClip(model, actorIdle(o.actor, findModel(packs, o.asset)?.animation) ?? null);
    const actor = castLook(o.asset, o.actor);
    let shape = cache.get(o.asset);
    if (!shape && !actor && !rig) cache.set(o.asset, (shape = assetModel(o.asset, packs)));
    const theta = (o.yaw * Math.PI) / 180,
      c = Math.cos(theta),
      s = Math.sin(theta);
    const unit = (rig ? 1 : (shape?.unit ?? VOXEL)) * o.scale;
    const project = (i: number, j: number, k: number) => {
      const u = (i - (shape?.w ?? 0) / 2) * unit,
        v = (k - (shape?.d ?? 0) / 2) * unit;
      const x = o.x + u * c + v * s,
        y = o.y - 70.5 + j * unit,
        z = o.z + v * c - u * s;
      const side = x * cos - z * sin,
        forward = x * sin + z * cos;
      const down = forward * rise - y * up;
      left = Math.min(left, side);
      right = Math.max(right, side);
      top = Math.min(top, down);
      bottom = Math.max(bottom, down);
      return { x: side, y: down, z: forward * up + y * rise };
    };
    const face = (p: Point, a: Point, b: Point, d: Point, color: number, light: number, triangle?: boolean) => {
      faces.push({
        p,
        q: { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z },
        r: { x: d.x - a.x, y: d.y - a.y, z: d.z - a.z },
        color,
        light,
        triangle,
      });
    };
    const light = (nx: number, ny: number, nz: number) => 0.84 + 0.23 * ny - 0.14 * nx + 0.064 * nz;
    if (!shape) {
      for (const f of rig ? modelFaces(rig) : figure(actor!)) {
        const [i, j, k] = f.normal;
        const x = i * c + k * s,
          z = k * c - i * s;
        if ((x * sin + z * cos) * up + j * rise <= 0) continue;
        if (faces.length >= 26000) return { ...info, note: 'Open Studio for the full model.' };
        const a = project(...f.a),
          b = project(...f.b),
          d = project(...f.c);
        if (!f.triangle) project(f.b[0] + f.c[0] - f.a[0], f.b[1] + f.c[1] - f.a[1], f.b[2] + f.c[2] - f.a[2]);
        face(a, a, b, d, f.color, light(x, j, z), f.triangle);
      }
      continue;
    }
    for (const [x, y, z, w, h, d, mat] of shape.pieces) {
      if (faces.length >= 26000) return { ...info, note: 'Open Studio for a full preview of this detailed model.' };
      const color = colors[mat] ?? 0xab9c89;
      const a = project(x, y, z),
        X = project(x + w, y, z),
        Y = project(x, y + h, z),
        Z = project(x, y, z + d);
      project(x + w, y, z + d);
      project(x + w, y + h, z + d);
      project(x, y + h, z + d);
      project(x + w, y + h, z);
      face(Y, a, X, Z, color, 1.09);
      const px = sin * c - cos * s > 0,
        pz = sin * s + cos * c > 0;
      face(px ? X : a, a, Y, Z, color, px ? light(c, 0, -s) : light(-c, 0, s));
      face(pz ? Z : a, a, X, Y, color, pz ? light(s, 0, c) : light(-s, 0, -c));
    }
  }
  const zoom = 0.89 * Math.min(width / (right - left), height / (bottom - top));
  const ox = (width - (left + right) * zoom) / 2,
    oy = (height - (top + bottom) * zoom) / 2;
  let work = 0;
  for (const { p, q, r, color, light, triangle } of faces) {
    const a = ox + p.x * zoom,
      b = oy + p.y * zoom,
      dx = q.x * zoom,
      dy = q.y * zoom,
      ex = r.x * zoom,
      ey = r.y * zoom;
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 0.00001) continue;
    const x0 = Math.max(0, Math.floor(a + Math.min(dx, 0) + Math.min(ex, 0))),
      x1 = Math.min(width, Math.ceil(a + Math.max(dx, 0) + Math.max(ex, 0)));
    const y0 = Math.max(0, Math.floor(b + Math.min(dy, 0) + Math.min(ey, 0))),
      y1 = Math.min(height, Math.ceil(b + Math.max(dy, 0) + Math.max(ey, 0)));
    work += (x1 - x0) * (y1 - y0);
    if (work > 1.5e7) return { ...info, note: 'Too many overlapping surfaces for a thumbnail. Inspect the model in Studio.' };
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const u = ((x + 0.5 - a) * ey - (y + 0.5 - b) * ex) / det,
          v = ((y + 0.5 - b) * dx - (x + 0.5 - a) * dy) / det;
        if (u < 0 || v < 0 || u > 1 || v > 1 || (triangle && u + v > 1)) continue;
        const z = p.z + q.z * u + r.z * v,
          i = y * width + x;
        if (z < zBuffer[i]) continue;
        zBuffer[i] = z;
        const l = triangle
          ? light
          : light *
            ((Math.min(u, 1 - u) * Math.abs(det)) / Math.hypot(ex, ey) < 0.68 ||
            (Math.min(v, 1 - v) * Math.abs(det)) / Math.hypot(dx, dy) < 0.68
              ? 0.89
              : 1);
        const k = y * stride + x * 4 + 1;
        bytes[k] = Math.min(255, (color >> 16) * l);
        bytes[k + 1] = Math.min(255, ((color >> 8) & 255) * l);
        bytes[k + 2] = Math.min(255, (color & 255) * l);
        bytes[k + 3] = 255;
      }
  }
  const row = width * 2 + 1,
    out = Buffer.alloc((row * height) / 2);
  // Resolve four subpixels. Average only covered samples to avoid dark haloes on transparency.
  for (let y = 0; y < height; y += 2)
    for (let x = 0; x < width; x += 2) {
      const i = y * stride + x * 4 + 1,
        k = (y / 2) * row + x * 2 + 1;
      const n = (bytes[i + 3] + bytes[i + 7] + bytes[i + stride + 3] + bytes[i + stride + 7]) / 255;
      if (!n) continue;
      for (let j = 0; j < 3; j++) out[k + j] = (bytes[i + j] + bytes[i + 4 + j] + bytes[i + stride + j] + bytes[i + stride + 4 + j]) / n;
      out[k + 3] = Math.round((255 * n) / 4);
    }
  return { ...info, image: pngImage(width / 2, height / 2, out) };
}
