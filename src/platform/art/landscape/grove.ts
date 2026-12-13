import { Blueprint, type Piece } from '@platform';
import { groundKeys, indexOfCell, landRadius as R, seaSurface, type Landscape } from './settings';
import { sampleNoise, type Ground } from './plan';

/** Local, per-cell seeds keep distant trees steady when a builder clears one site.
 * The leaves and trunks are ordinary editable blocks, shared by the studio mesh. */
export function landscapeGrove(s: Landscape, g: Ground, blocked: ReadonlySet<number> = new Set()) {
  const pieces: Piece[] = [],
    flowers: Piece[] = [];
  if (!s.foliage) return { pieces, flowers };
  const seed = s.seed ^ 1154;
  const put = (x: number, y: number, z: number, w: number, h: number, d: number, block: string) =>
    pieces.push([x, y, z, w, h, d, 'vale_' + block]);
  const ready = (x: number, z: number) => {
    const i = indexOfCell(x, z);
    return g.plants[i] && !blocked.has(i) && (x - s.spawn.x) ** 2 + (z - s.spawn.z) ** 2 > 12;
  };
  const occupied = new Set<number>();
  const set = (x: number, z: number, r: number) => {
    for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) occupied.add(indexOfCell(x + k, z + j));
  };
  const crown = (x: number, y: number, z: number, r: number, light: string, dark: string) => {
    const side = r * 2 - 1;
    put(x - r, y, z - r + 1, side + 2, 1, side, dark);
    put(x - r + 1, y, z - r, side, 1, side + 2, dark);
    put(x - r + 1, y + 1, z - r + 1, side, 1, side, light);
  };
  for (let j = -R + 4; j < R - 4; j += 6)
    for (let k = -R + 4; k < R - 4; k += 6) {
      const x = k + Math.floor(sampleNoise(seed, k, j) * 3),
        z = j + Math.floor(sampleNoise(seed + 1, k, j) * 3);
      const i = indexOfCell(x, z),
        y = g.heights[i],
        type = groundKeys[g.materials[i]];
      if (!ready(x, z) || y <= seaSurface || sampleNoise(seed + 2, x, z) > s.foliage * 0.009 || occupied.has(i)) continue;
      const leaf = sampleNoise(seed + 3, x, z),
        r = sampleNoise(seed + 4, x, z);
      if (type === 'stone' || type === 'clay' || (type === 'snow' && leaf < 0.4)) {
        const rock = type === 'clay' ? 'clay' : 'rock';
        put(x, y, z, 1, 1 + Math.floor(2.5 * r), 1, rock);
        if (type === 'snow') put(x, y + 1 + Math.floor(2.5 * r), z, 1, 1, 1, 'snow');
        set(x, z, 1);
        continue;
      }
      if (type !== 'turf' && type !== 'fern' && type !== 'snow' && type !== 'sand') continue;
      let clear = true;
      for (let a = x - 2; a <= x + 2 && clear; a++)
        for (let b = z - 2; b <= z + 2; b++) {
          const t = indexOfCell(a, b);
          if (g.heights[t] > y + 2 || !ready(a, b)) {
            clear = false;
            break;
          }
        }
      if (!clear) continue;
      set(x, z, 2);
      if (s.preset === 'coast' && type === 'sand') {
        put(x, y, z, 1, 4, 1, 'bark');
        put(x + 1, y + 3, z, 1, 3, 1, 'bark');
        for (const a of [-1, 1])
          for (const v of [true, false]) {
            put(x + 1 + (v && a < 0 ? -2 : 0), y + 6, z + (!v && a < 0 ? -2 : 0), v ? 3 : 1, 1, v ? 1 : 3, 'tip');
            put(x + 1 + (v ? a * 2 : 0), y + 5, z + (v ? 0 : a * 2), 1, 1, 1, 'leaf');
          }
        put(x + 1, y + 7, z, 1, 1, 1, 'leaf');
      } else if (type === 'snow' || s.preset === 'peaks' || leaf < 0.27) {
        const h = r > 0.5 ? 8 : 6,
          tip = type === 'snow' ? 'snow' : 'leaf';
        put(x, y, z, 1, h - 1, 1, 'bark');
        crown(x, y + 2, z, 2, tip, 'reed');
        crown(x, y + h - 3, z, 1, tip, 'leaf');
        put(x, y + h - 1, z, 1, 1, 1, 'tip');
        if (type === 'snow') put(x, y + h, z, 1, 1, 1, 'snow');
      } else {
        const h = 3 + Math.floor(2.8 * r),
          bloom = leaf > 0.75,
          mid = bloom ? 'bloom' : 'leaf',
          light = bloom ? 'flower' : 'tip';
        put(x, y, z, 1, h + 1, 1, 'bark');
        put(x - 1, y + h - 1, z, 3, 1, 1, 'bark');
        crown(x, y + h, z, 2, light, mid);
        const sign = r > 0.5 ? 1 : -1;
        crown(x + sign, y + h + 1, z + 1, 1, light, mid);
        put(x + sign, y + h + 2, z, 1, 1, 1, light);
        put(x - sign * 2, y + h - 1, z - 1, 1, 1, 2, mid);
      }
    }
  for (let z = -R + 1; z < R; z++)
    for (let x = -R + 1; x < R; x++) {
      const i = indexOfCell(x, z);
      if (!ready(x, z) || occupied.has(i) || g.heights[i] < 64 || g.materials[i] > 1) continue;
      const patch = sampleNoise(seed + 6, Math.floor(x / 4), Math.floor(z / 4));
      if (sampleNoise(seed + 5, x, z) > s.foliage * (patch > 0.72 ? 0.0011 : 0.00011)) continue;
      const name = patch < 0.8 ? 'ice' : patch < 0.91 ? 'honey' : 'rose';
      flowers.push([x, g.heights[i], z, 1, 1, 1, 'vale_' + name]);
    }
  return { pieces, flowers };
}

/** Split sparse decorations into small footprints to avoid allocating a full world volume. */
export function landscapeStructures(pieces: Piece[]) {
  const batches = new Map<string, Piece[]>();
  for (const p of pieces) {
    const key = Math.floor(p[0] / 16) + ',' + Math.floor(p[2] / 16);
    const list = batches.get(key) ?? [];
    list.push(p);
    batches.set(key, list);
  }
  return [...batches.values()].map((list) => {
    const interval = (i: 0 | 1 | 2) => {
      let min = Infinity,
        max = -Infinity;
      for (const a of list) {
        min = Math.min(min, a[i]);
        max = Math.max(max, a[i] + a[(i + 3) as 3 | 4 | 5]);
      }
      return { min, size: max - min };
    };
    const x = interval(0),
      y = interval(1),
      z = interval(2);
    const tree = new Blueprint({ x: x.min, y: y.min, z: z.min }, { x: x.size, y: y.size, z: z.size });
    for (const [a, b, c, w, h, d, block] of list) tree.fill({ x: a, y: b, z: c }, { x: a + w - 1, y: b + h - 1, z: c + d - 1 }, block);
    return tree;
  });
}
