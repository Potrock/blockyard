import type { Piece } from './scene';
import { colors } from './materials';

type Model = { pieces: readonly Piece[]; w: number; h: number; d: number };

/** The same transparent, CPU-only thumbnail in Studio and in the remote creator tools.
 * +Z is the front. Walking toward the camera in all three axes gives painter's order
 * even for overlapping boxes and hollow structures, without a depth buffer. */
export function renderAsset(model: Model, width: number, height: number, view: 'front' | 'back' | 'iso' = 'iso'): Uint8ClampedArray {
  const { pieces, w, h, d } = model;
  const out = new Uint8ClampedArray(width * height * 4);
  if (!pieces.length) return out;
  const W = width * 2, H = height * 2;
  const samples = new Uint32Array(W * H);
  // One empty cell at the edges lets face tests and corner samples use the same offsets.
  const row = w + 2, layer = row * (d + 2);
  const grid = new Uint32Array(layer * (h + 2));
  const yaw = view === 'iso' ? Math.PI / 5 : 0, pitch = view === 'iso' ? Math.PI / 7 : 0;
  const cos = Math.cos(yaw), sin = Math.sin(yaw), rise = Math.sin(pitch), up = Math.cos(pitch);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x, y, z, a, b, c, block] of pieces) {
    const i = view === 'back' ? w - x - a : x, k = view === 'back' ? d - z - c : z;
    // Fit the silhouette. The empty corners of a tree or a tower can be very large.
    left = Math.min(left, i * cos - (k + c) * sin);
    right = Math.max(right, (i + a) * cos - k * sin);
    top = Math.min(top, (i * sin + k * cos) * rise - (y + b) * up);
    bottom = Math.max(bottom, ((i + a) * sin + (k + c) * cos) * rise - y * up);
    const color = colors[block] | 0x1000000;
    for (let j = y; j < y + b; j++) for (let l = k; l < k + c; l++) {
      const start = (j + 1) * layer + (l + 1) * row + i + 1;
      grid.fill(color, start, start + a);
    }
  }
  const s = 0.9 * Math.min(W / (right - left), H / (bottom - top));
  const ox = (W - (left + right) * s) / 2, oy = (H - (top + bottom) * s) / 2;
  const xx = cos * s, xy = sin * rise * s, yy = -up * s, zx = -sin * s, zy = cos * rise * s;
  // A corner darkens with each nearby solid, most of all where two walls meet.
  function occlusion(n: number, u: number, v: number) {
    const sides = Number(!!grid[n + u]) + Number(!!grid[n + v]);
    return sides === 2 ? 0.59 : 1 - 0.14 * (sides + Number(!!grid[n + u + v]));
  }
  // Precompute the inverse projection once for each of the three visible face directions.
  function plane(ux: number, uy: number, vx: number, vy: number, u: number, v: number, light: number) {
    const det = ux * vy - uy * vx;
    const du = vy / det, dv = -uy / det, eu = -vx / det, ev = ux / det;
    const x0 = Math.min(0, ux) + Math.min(0, vx), y0 = Math.min(0, uy) + Math.min(0, vy);
    const x1 = x0 + Math.abs(ux) + Math.abs(vx), y1 = y0 + Math.abs(uy) + Math.abs(vy);
    return (x: number, y: number, n: number, color: number) => {
      const a = occlusion(n, -u, -v), b = occlusion(n, u, -v), c = occlusion(n, -u, v), d = occlusion(n, u, v);
      const r = ((color >> 16) & 255) * light, g = ((color >> 8) & 255) * light, blue = (color & 255) * light;
      const start = Math.floor(x + x0), end = Math.ceil(x + x1), stop = Math.ceil(y + y1);
      for (let j = Math.floor(y + y0); j < stop; j++) {
        const py = j + 0.5 - y;
        let f = (start + 0.5 - x) * du + py * eu, t = (start + 0.5 - x) * dv + py * ev;
        for (let i = start; i < end; i++, f += du, t += dv) {
          if (f < -1e-6 || f > 1.000001 || t < -1e-6 || t > 1.000001) continue;
          const l = (a + f * (b - a)) * (1 - t) + (c + f * (d - c)) * t;
          samples[j * W + i] = 0x1000000 | (Math.min(255, r * l) << 16) | (Math.min(255, g * l) << 8) | Math.min(255, blue * l);
        }
      }
    };
  }
  const front = plane(xx, xy, 0, yy, 1, layer, view === 'iso' ? 0.97 : 1);
  const side = view === 'iso' && plane(zx, zy, 0, yy, row, layer, 0.76);
  const cap = view === 'iso' && plane(xx, xy, zx, zy, 1, row, 1.1);
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) {
    let n = (y + 1) * layer + (z + 1) * row + 1;
    for (let x = 0; x < w; x++, n++) {
      const color = grid[n];
      if (!color) continue;
      const i = ox + x * xx + z * zx, j = oy + x * xy + y * yy + z * zy;
      if (!grid[n + row]) front(i + zx, j + zy, n + row, color);
      if (side && !grid[n + 1]) side(i + xx, j + xy, n + 1, color);
      if (cap && !grid[n + layer]) cap(i, j + yy, n + layer, color);
    }
  }
  // Four coverage samples per output pixel. Transparent samples affect alpha only.
  for (let y = 0, p = 0; y < H; y += 2) for (let x = 0; x < W; x += 2, p += 4) {
    const n = y * W + x;
    const a = samples[n], b = samples[n + 1], c = samples[n + W], d = samples[n + W + 1];
    const count = (a >> 24) + (b >> 24) + (c >> 24) + (d >> 24);
    if (!count) continue;
    const rb = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff);
    out[p] = (rb >> 16) / count;
    out[p + 1] = (((a & 0xff00) + (b & 0xff00) + (c & 0xff00) + (d & 0xff00)) >> 8) / count;
    out[p + 2] = (rb & 1023) / count;
    out[p + 3] = 255 * count / 4;
  }
  return out;
}
