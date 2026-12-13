import type { Piece } from '@platform';
import { localToCell } from './sites';
import { indexOfCell, lowest } from './settings';
import type { Ground } from './plan';

/** Place both the visible masonry and the collision for carved models on the same grid.
 * A quarter turn is always around the center of the anchor block. */
export function landscapeBuildings(g: Ground) {
  const blocks: Piece[] = [];
  const walk = g.heights.slice();
  const obstacles: Piece[] = [];
  const sites = g.sites ?? [];
  for (const site of sites) {
    const { y } = site;
    function rect(x: number, dy: number, z: number, w: number, h: number, d: number, name: string): Piece {
      const a = localToCell(site, x, z),
        b = localToCell(site, x + w - 1, z + d - 1);
      return [Math.min(a.x, b.x), y + dy, Math.min(a.z, b.z), Math.abs(a.x - b.x) + 1, h, Math.abs(a.z - b.z) + 1, 'vale_' + name];
    }
    const put = (...args: Parameters<typeof rect>) => blocks.push(rect(...args));
    const barrier = (...args: Parameters<typeof rect>) => {
      const box = rect(...args);
      blocks.push(box);
      obstacles.push(box);
    };
    function beam(x: number, z: number) {
      const p = localToCell(site, x, z);
      const base = Math.max(lowest - 1, g.heights[indexOfCell(p.x, p.z)] - 1);
      if (base < y - 1) put(x, base - y, z, 1, y - 1 - base, 1, 'beam');
    }
    function floor(x: number, z: number, w: number, d: number) {
      put(x, -1, z, w, 1, d, 'timber');
      for (let a = 0; a < w; a++)
        for (let b = 0; b < d; b++) {
          const p = localToCell(site, x + a, z + b),
            i = indexOfCell(p.x, p.z);
          walk[i] = Math.max(y, walk[i]);
        }
    }
    switch (site.kind) {
      case 'mill':
        put(-3, -1, -3, 7, 1, 7, 'paving');
        barrier(-2, 0, -2, 5, 6, 5, 'frame');
        put(-1, 6, -1, 3, 2, 3, 'frame');
        break;
      case 'beacon':
        barrier(-2, 0, -2, 5, 4, 5, 'frame');
        put(-1, 4, -1, 3, 9, 3, 'frame');
        break;
      case 'orchard':
        barrier(0, 0, 0, 1, 4, 1, 'frame');
        break;
      case 'bridge':
        floor(-8, -1, 17, 3);
        for (const s of [-1, 1]) {
          barrier(-7, 0, s * 2, 15, 1, 1, 'frame');
          for (const j of [-4, 0, 4]) beam(j, s);
        }
        break;
      case 'pier':
        floor(-1, -6, 3, 13);
        for (const s of [-1, 1]) {
          barrier(s * 2, 0, -3, 1, 1, 8, 'frame');
          for (const j of [-6, -2, 2]) beam(s, j);
          put(s * 2, -2, -6, 1, 3, 1, 'beam');
        }
        break;
      case 'cabin':
        cottage(put);
        // Rigid props use a small set of wall colliders instead of every beam and window.
        for (const s of [-1, 1]) {
          obstacles.push(rect(3 * s, 0, -2, 1, 4, 5, 'wall'));
          obstacles.push(rect(s < 0 ? -3 : 1, 0, 3, 3, 4, 1, 'wall'));
        }
        obstacles.push(rect(-3, 0, -3, 7, 4, 1, 'wall'));
        break;
    }
  }
  return { blocks, obstacles, walk, sites };
}

/** A walk-in timber frame. Split each course at its windows and door so there are
 * no overlapping fills, even when Blueprint batches fall in different chunks. */
function cottage(put: (x: number, y: number, z: number, w: number, h: number, d: number, name: string) => void) {
  put(-3, -1, -3, 7, 1, 7, 'timber');
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) put(3 * s, 0, 3 * t, 1, 4, 1, 'beam');
    for (const x of [-2, -1, 0, 1, 2]) {
      if (x || s < 0) {
        put(x, 0, s * 3, 1, 1, 1, 'paving');
        put(x, 1, s * 3, 1, 2, 1, Math.abs(x) === 2 || (!x && s < 0) ? 'window' : 'wall');
      }
      put(3 * s, 0, x, 1, 1, 1, 'paving');
      put(3 * s, 1, x, 1, 2, 1, Math.abs(x) === 1 ? 'window' : 'wall');
    }
    put(-2, 3, 3 * s, 5, 1, 1, 'beam');
    put(3 * s, 3, -2, 1, 1, 5, 'beam');
    for (let i = 0; i < 3; i++) {
      const w = 3 - i;
      put(-w, 4 + i, s * 3, w * 2 + 1, 1, 1, 'wall');
    }
    put(0, 7, 3 * s, 1, 1, 1, 'window');
  }
  for (let x = -4; x <= 4; x++) {
    const y = 8 - Math.abs(x);
    put(x, y, -4, 1, 1, 9, x === 0 ? 'beam' : 'roof');
    if (Math.abs(x) <= 2) put(x, 4, -2, 1, 1, 5, 'timber');
  }
  put(2, 7, -2, 1, 3, 1, 'stone');
  put(2, 10, -2, 1, 1, 1, 'beam');
}
