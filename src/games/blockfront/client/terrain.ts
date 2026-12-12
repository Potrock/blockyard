import type { MapSpec } from '../map';

export interface Terrain {
  image: HTMLCanvasElement;
  x: number;
  z: number;
  width: number;
  height: number;
}

const maps = new Map<string, Terrain>();

/** A plan at street level, shared by the full map and the rotating radar. Kept offscreen once built. */
export function terrain(map: MapSpec): Terrain {
  const cached = maps.get(map.id);
  if (cached) return cached;
  const { min, max } = map.bounds;
  const x = Math.floor(min.x),
    z = Math.floor(min.z);
  const width = Math.ceil(max.x) - x + 1,
    height = Math.ceil(max.z) - z + 1;
  const image = document.createElement('canvas');
  image.width = width * 3;
  image.height = height * 3;
  const ctx = image.getContext('2d')!;
  const strata = new Uint8Array(width * height);
  const solid = (a: number, b: number, c: number) => {
    for (let i = map.structures.length - 1; i >= 0; --i) {
      const block = map.structures[i].get(a, b, c);
      if (block !== undefined) return block !== 'air' && block !== 'water' && block !== 'glass';
    }
    return b < map.floorY;
  };
  // Read low walls as cover, bridges as raised paths, deep cuts as trenches.
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) {
      const at = (dy: number) => solid(x + u, map.floorY + dy, z + v);
      strata[v * width + u] = at(1) ? (at(3) ? 5 : 4) : at(0) ? 3 : !at(-1) ? 0 : at(4) ? 2 : 1;
    }
  }
  const colors = ['#111f30', '#192e40', '#243e50', '#355265', '#466579', '#516e81'];
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) {
      const at = v * width + u,
        level = strata[at];
      ctx.fillStyle = colors[level];
      ctx.fillRect(u * 3, v * 3, 3, 3);
      if (level < 3) continue;
      ctx.fillStyle = '#88a6b8';
      if (strata[at - 1] < level) ctx.fillRect(u * 3, v * 3, 1, 3);
      if (strata[at - width] < level) ctx.fillRect(u * 3, v * 3, 3, 1);
    }
  }
  ctx.fillStyle = '#abcfe71f';
  for (let u = (width % 16) / 2; u < width; u += 16) ctx.fillRect(Math.round(u * 3), 0, 1, height * 3);
  for (let v = (height % 16) / 2; v < height; v += 16) ctx.fillRect(0, Math.round(v * 3), width * 3, 1);
  const result = { image, x, z, width, height };
  maps.set(map.id, result);
  return result;
}
