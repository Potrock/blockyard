import { groundKeys, indexOfCell, inside, landRadius as R, landSide as side, seaSurface, type Cell } from './settings';
import { sampleNoise, type Ground } from './plan';
import type { Piece } from '@platform';
import type { LandColors } from './paint';
import { localToCell, type SiteKind } from './sites';

// Overhead footprints fit the same odd-sized cells as the structures. The
// patterns also appear in the low-resolution maps returned by read_terrain.
const overhead: Record<SiteKind, string[]> = {
  cabin: ['ddddddddd', ...Array<string>(7).fill('rRRRdRRRr'), 'ddddddddd'],
  mill: ['..ddd..', '.ddddd.', '.ddGdd.', '.ddddd.', '.ddddd.', '..ddd..', '..GdG..'],
  bridge: ['.GGGGGGGGGGGGGGG.', 'wwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWW', 'wwwwwwwwwwwwwwwww', '.GGGGGGGGGGGGGGG.'],
  pier: ['dwwwd', ...Array<string>(2).fill('.wWw.'), ...Array<string>(8).fill('GwWwG'), '.wWw.', '.wWw.'],
  orchard: ['.lll.', 'lllLl', 'lLLLl', 'llLll', '.lll.'],
  beacon: ['.ddd.', 'drrrd', 'drGrd', 'drrrd', '.ddd.'],
};
const ink: Record<string, number> = {
  G: 0xffc051,
  d: 0x264761,
  R: 0xe46748,
  r: 0xbe4039,
  W: 0xe09250,
  w: 0xb2673d,
  l: 0x24714e,
  L: 0x64ba4c,
};

export interface ChartOptions {
  scale?: number;
  grid?: boolean;
  grove?: { pieces: Piece[]; flowers: Piece[] };
  spawn?: Cell;
  objects?: Cell[];
}
const adjust = (color: number, k: number) => {
  const channel = (s: number) => Math.min(255, Math.max(0, ((color >> s) & 255) + k));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
};
/** Topographic view shared by Studio and MCP. The first pixel is at -X, -Z. */
export function landscapePixels(g: Ground, c: LandColors, { scale = 5, grid, grove, spawn, objects }: ChartOptions = {}) {
  const width = side * scale;
  const data = new Uint8ClampedArray(width * width * 4);
  const put = (x: number, y: number, color: number) => {
    const p = (y * width + x) * 4;
    data[p] = color >> 16;
    data[p + 1] = (color >> 8) & 255;
    data[p + 2] = color & 255;
    data[p + 3] = 255;
  };
  const high = g.heights.slice();
  const paint = new Uint32Array(side ** 2);
  for (let i = 0; i < high.length; i++) {
    const d = seaSurface - high[i];
    if (d > 0) {
      high[i] = seaSurface;
      const f = Math.min(1, d / 8);
      const mix = (s: number) => Math.round(((c.water >> s) & 255) * (1 - f) + ((c.deep >> s) & 255) * f);
      paint[i] = (mix(16) << 16) | (mix(8) << 8) | mix(0);
    } else paint[i] = c[groundKeys[g.materials[i]]];
  }
  if (grove)
    for (const [x, y, z, w, h, d, mat] of grove.pieces) {
      const color = c[mat.slice(5) as keyof LandColors];
      if (color === undefined) continue;
      for (let k = z; k < z + d; k++)
        for (let j = x; j < x + w; j++)
          if (inside(j, k)) {
            const i = indexOfCell(j, k);
            if (y + h >= high[i]) {
              high[i] = y + h;
              paint[i] = color;
            }
          }
    }
  const clamp = (n: number) => Math.max(-R, Math.min(R, n));
  const at = (x: number, z: number) => high[indexOfCell(clamp(x), clamp(z))];
  for (let z = -R; z <= R; z++)
    for (let x = -R; x <= R; x++) {
      const i = indexOfCell(x, z),
        y = high[i],
        top = at(x, z - 1),
        left = at(x - 1, z),
        below = at(x, z + 1),
        right = at(x + 1, z);
      const variation = (sampleNoise(1895, x, z) - 0.5) * 9;
      const shade = Math.round(
        variation + Math.max(-50, Math.min(24, (y - left) * 10 + (y - top) * 15 + (right - y) * 3 + (below - y) * 4)),
      );
      const color = adjust(paint[i], shade);
      const dark = adjust(color, -27),
        light = adjust(color, 22),
        line = adjust(color, -13);
      const u = (x + R) * scale,
        v = (z + R) * scale;
      for (let j = 0; j < scale; j++)
        for (let k = 0; k < scale; k++) {
          const edge = (j === scale - 1 && below < y) || (k === scale - 1 && right < y);
          const rim = (j === 0 && top < y) || (k === 0 && left < y);
          const mark = grid && ((j === 0 && z % 8 === 0) || (k === 0 && x % 8 === 0));
          put(u + k, v + j, edge ? dark : rim ? light : mark ? line : color);
        }
    }
  if (grove) for (const [x, , z] of grove.flowers) put((x + R) * scale + 1, (z + R) * scale + 1, 0xffe397);
  for (const site of g.sites ?? []) {
    const shape = overhead[site.kind];
    for (let j = 0; j < shape.length; j++) {
      const line = shape[j];
      for (let i = 0; i < line.length; i++) {
        const shade = ink[line[i]];
        if (!shade) continue;
        const { x, z } = localToCell(site, i - (line.length - 1) / 2, j - (shape.length - 1) / 2);
        const u = (x + R) * scale,
          v = (z + R) * scale;
        for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) put(u + a, v + b, a === 0 || b === 0 ? adjust(shade, 13) : shade);
      }
    }
  }
  function pin({ x, z }: Cell, color: number) {
    const u = (Math.floor(x) + R) * scale + Math.floor(scale / 2),
      v = (Math.floor(z) + R) * scale + Math.floor(scale / 2);
    for (let j = -scale; j <= scale; j++)
      for (let k = -scale; k <= scale; k++) {
        if (u + k < 0 || u + k >= width || v + j < 0 || v + j >= width) continue;
        const d = Math.abs(j) + Math.abs(k);
        if (d <= scale + 1) put(u + k, v + j, d < scale ? color : 0x242136);
      }
  }
  objects?.forEach((o) => pin(o, 0xffce4b));
  if (spawn) pin(spawn, 0xffffff);
  return { width, data };
}
