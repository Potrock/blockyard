import type { BlockDefinition } from '../api/types';
type Vector = [number, number, number];
export interface Swatch {
  block: string;
  face: number;
  x: number;
  y: number;
}
/** +X, −X, +Y, −Y, +Z, −Z. Right and up are chosen so their cross product points out. */
const axes: [Vector, Vector, Vector][] = [
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
];
// Studio templates occupy a few hundred metres. Integer keys also work for negative coordinates.
const key = (x: number, y: number, z: number) => (y * 2048 + z) * 2048 + x;
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

type Shape = NonNullable<BlockDefinition['boxes']>;
export interface GroundTile {
  name: string;
  faces: Swatch[];
  boxes?: Shape;
  glow?: number;
}
export interface GroundInput {
  boxes: Int16Array;
  tiles: GroundTile[];
  floor?: number | { radius: number; heights: Uint8Array };
  size: number;
  lean: boolean;
}
export type GroundOutput = ReturnType<typeof groundGeometry>;

/** Pure CPU build, also used synchronously for small maps and without workers.
 * All dimensions are integer cells. Each seventh word is the tile index. */
export function groundGeometry({ boxes, tiles, floor, size, lean }: GroundInput) {
  const belowGround = (x: number, z: number) => {
    if (floor === undefined) return -Infinity;
    if (typeof floor === 'number') return floor;
    const r = floor.radius;
    if (Math.abs(x) > r || Math.abs(z) > r) return -Infinity;
    return floor.heights[(z + r) * (2 * r + 1) + x + r];
  };
  const cells = new Map<number, [number, number, number, number]>();
  for (let a = 0; a < boxes.length; a += 7) {
    const x = boxes[a],
      y = boxes[a + 1],
      z = boxes[a + 2],
      w = boxes[a + 3],
      h = boxes[a + 4],
      d = boxes[a + 5],
      id = boxes[a + 6];
    for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) for (let j = y; j < y + h; j++) cells.set(key(i, j, k), [i, j, k, id]);
  }
  const partial = new Map<number, Shape>();
  for (const [id, tile] of tiles.entries()) {
    if (tile.boxes) partial.set(id, tile.boxes);
  }
  const solid = partial.size
    ? (id: number) => {
        const cell = cells.get(id);
        return !!cell && !partial.has(cell[3]);
      }
    : (id: number) => cells.has(id);
  const light = new Map<number, number>();
  const sunlight = (x: number, y: number, z: number) => {
    const at = key(x, y, z);
    const cached = light.get(at);
    if (cached !== undefined) return cached;
    let shade = 0;
    for (let step = 1; step <= 8; step++) {
      const k = key(x - Math.floor(0.67 * step), y + step, z + Math.floor(0.72 * step));
      const count = Number(solid(k)) + Number(solid(k - 1)) + Number(solid(k - 2048)) + Number(solid(k - 2049));
      shade = Math.max(shade, count * (0.113 - 0.006 * step));
      if (count === 4) break;
    }
    light.set(at, 1 - shade);
    return 1 - shade;
  };
  const faces = axes.map(([n, u, v]) => ({ n, u, v, delta: key(...n), du: key(...u), dv: key(...v) }));
  // Cull once, then write directly to the exact GPU buffers. Large worlds
  // previously needed growing JS arrays plus a second copy of every vertex.
  const visible = new Uint8Array(cells.size);
  let count = 0,
    cell = 0;
  for (const [id, [x, y, z, block]] of cells) {
    const shapes = partial.get(block);
    if (shapes) {
      visible[cell++] = 63;
      count += shapes.length * 6;
      continue;
    }
    let mask = 0;
    for (let f = 0; f < 6; f++) {
      const { n, delta } = faces[f];
      if (solid(id + delta) || (floor !== undefined && f !== 2 && y + n[1] < belowGround(x + n[0], z + n[2]))) continue;
      mask |= 1 << f;
      ++count;
    }
    visible[cell++] = mask;
  }
  const position = new Float32Array(count * 12),
    normal = new Float32Array(count * 12),
    color = new Float32Array(count * 12),
    uv = new Float32Array(count * 8);
  const index = count * 4 >= 65535 ? new Uint32Array(count * 6) : new Uint16Array(count * 6);
  const levels = [0, 0, 0, 0];
  let vertex = 0,
    triangle = 0;
  cell = 0;
  const cube = [undefined];
  for (const [id, [x, y, z, block]] of cells) {
    const mask = visible[cell++];
    if (!mask) continue;
    const details = tiles[block];
    const swatch = details.faces;
    const variation = 0.95 - (Math.abs(x * 11 + y * 7 + z * 29) % 5) * 0.021;
    for (const box of details.boxes ?? cube)
      for (let f = 0; f < 6; f++) {
        if (!(mask & (1 << f))) continue;
        const { n, u, v, delta, du, dv } = faces[f];
        const outside = id + delta;
        const base = vertex;
        const tex = swatch[f];
        for (const [i, j] of corners) {
          const dx = n[0] + i * u[0] + j * v[0],
            dy = n[1] + i * u[1] + j * v[1],
            dz = n[2] + i * u[2] + j * v[2];
          const px = x + (box ? box[dx > 0 ? 3 : 0] / 16 - 0.5 : dx / 2);
          const py = y + (box ? box[dy > 0 ? 4 : 1] / 16 - 0.5 : dy / 2);
          const pz = z + (box ? box[dz > 0 ? 5 : 2] / 16 - 0.5 : dz / 2);
          const t = vertex * 3;
          position[t] = px;
          position[t + 1] = py - 70;
          position[t + 2] = pz;
          normal[t] = n[0];
          normal[t + 1] = n[1];
          normal[t + 2] = n[2];
          uv[vertex * 2] = (tex.x + (i + 1) * 8) / size;
          uv[vertex * 2 + 1] = (tex.y + (1 - j) * 8) / size;
          const a = solid(outside + du * i),
            b = solid(outside + dv * j);
          const occlusion = box ? 0 : a && b ? 3 : Number(a) + Number(b) + Number(solid(outside + du * i + dv * j));
          const sun = !lean && !box && f === 2 ? sunlight(px + 0.5, y, pz + 0.5) : 1;
          const value = details.name === 'glowstone' ? 2.25 : variation * (1 - 0.19 * occlusion) * sun + (details.glow ?? 0) * 2;
          color[t] = color[t + 1] = value;
          color[t + 2] = value * (1 + occlusion * 0.05);
          levels[vertex++ - base] = value;
        }
        const flip = levels[0] + levels[2] > levels[1] + levels[3];
        index[triangle++] = base;
        index[triangle++] = base + 1;
        index[triangle++] = base + (flip ? 3 : 2);
        index[triangle++] = base + (flip ? 1 : 0);
        index[triangle++] = base + 2;
        index[triangle++] = base + 3;
      }
  }

  return { position, normal, color, uv, index };
}
