import type { Matrix4 } from 'three';
import { HAND_FOV } from '../character/hand-motion';
import type { Surface } from '../studio/model/mesh-source';
import { raster, type PaintedMesh } from '../studio/model/raster';
import { pngImage } from './png';

export interface HandPart {
  matrix: Matrix4;
  mesh: PaintedMesh | Surface;
  hand?: 'left' | 'right';
}

const halfField = Math.tan((HAND_FOV * Math.PI) / 360);
const hands = ['left', 'right'] as const;
const round = (value: number) => Math.round(value * 1000) / 1000;

/** A 70-degree camera like the fitting room. Use reciprocal depth for the
 * z-buffer and UV interpolation. Never run the uploaded model in a browser
 * on the host. Memory, output dimensions and fragment work are bounded. */
export function handCanvas(frames: HandPart[][], portrait: boolean, draw = true) {
  const short = frames.length === 1 ? 360 : 252;
  const w = portrait ? short : (short * 16) / 9;
  const h = portrait ? (short * 16) / 9 : short;
  const width = portrait ? w * frames.length : w;
  const height = portrait ? h : h * frames.length;
  const image = draw ? Buffer.alloc(height * (width * 4 + 1)) : undefined;
  const nx = w * 2;
  const { owner, depth, pixels, clipped, add, clear } = raster(w, h, { halfField }, draw);
  const coverage = frames.map((frame, frameIndex) => {
    if (frameIndex) clear();
    for (const { matrix, mesh, hand } of frame) add(mesh, matrix, hand === 'left' ? 1 : hand === 'right' ? 2 : 0);
    // Count visible samples after both hands and both props have been drawn.
    const tally = [0, 0, 0];
    const offsetX = portrait ? frameIndex * w : 0,
      offsetY = portrait ? 0 : frameIndex * h;
    if (!image) {
      for (const id of owner) tally[id]++;
    } else
      for (let y = 0; y < h; y++) {
        const shade = Math.round(46 - (26 * y) / h);
        const bg = (shade << 16) | ((shade + 14) << 8) | (shade + 26);
        for (let x = 0; x < w; x++) {
          const dest = (y + offsetY) * (width * 4 + 1) + 1 + 4 * (x + offsetX);
          const start = 2 * (y * nx + x);
          let r = 0,
            g = 0,
            b = 0;
          for (let i = 0; i < 4; i++) {
            const px = start + (i & 1) + (i >> 1) * nx;
            const value = depth[px] ? pixels[px] : bg;
            tally[owner[px]]++;
            r += value >> 16;
            g += (value >> 8) & 255;
            b += value & 255;
          }
          image[dest] = (r + 2) >> 2;
          image[dest + 1] = (g + 2) >> 2;
          image[dest + 2] = (b + 2) >> 2;
          image[dest + 3] = 255;
        }
      }
    return hands.flatMap((hand, index) => {
      if (!frame.some((part) => part.hand === hand)) return [];
      const id = index + 1;
      return [
        { hand, screenPercent: round((100 * tally[id]) / owner.length), clipped: clipped.has(id), coversCenter: owner[h * nx + w] === id },
      ];
    });
  });
  return { coverage, image: image && pngImage(width, height, image) };
}
