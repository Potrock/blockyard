import { Blueprint, type BlockDefinition, type BlockRef } from '@platform';

export type ParkSpecies = 'oak' | 'birch' | 'spruce' | 'blossom' | 'maple';

/** Bark, shade, body and tip colours, in sRGB. Supply different blocks to
 * parkTree() or use these as swatches for a completely different material. */
export const parkPalette = {
  oak: ['#774536', '#17644d', '#339553', '#89ca4d'],
  birch: ['#f1deba', '#558c42', '#8dc043', '#c4e45a'],
  spruce: ['#583a37', '#134c4a', '#177563', '#379c72'],
  blossom: ['#703e43', '#bf516a', '#f38092', '#ffc1af'],
  maple: ['#6d3636', '#c45a2c', '#f48c33', '#ffd35f'],
} as const;

export interface TreeForm {
  species?: ParkSpecies;
  seed?: number;
  /** Centre height, horizontal radius and half-height of the crown, in metres. */
  center?: number;
  radius?: number;
  height?: number;
}

/** A box centred on x,y,z with half-extents w,h,d, all in metres. */
export interface ParkLimb {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  tone: 0 | 1 | 2 | 3;
}

/** Emit simple cuboids for a batch or a custom mesh. The same seed always
 * grows the same crown. This representation has no dependency on a renderer. */
export function parkLimbs(form: TreeForm = {}) {
  const species = form.species ?? 'oak';
  let seed = form.seed ?? 0;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pine = species === 'spruce';
  const size = (n: number | undefined, def: number) => Number.isFinite(n) ? Math.min(24, Math.max(0.3, n!)) : def;
  const r = size(form.radius, pine ? 2.15 : 2.6);
  const h = size(form.height, pine ? 3.4 : 2);
  const y = size(form.center, pine ? 5.2 : 4.6);
  const pieces: ParkLimb[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, tone: ParkLimb['tone']) => {
    pieces.push({ x, y, z, w, h, d, tone });
  };
  const girth = Math.min(species === 'birch' ? 0.19 : 0.275, r * 0.22);
  add(0, y * 0.49, 0, girth, y * 0.56, girth, 0);
  add(0, 0.17, 0, girth * 1.55, 0.28, girth * 1.55, 0);
  if (pine) {
    for (let j = 0; j < 5; j++) {
      const tier = y + (j * 0.38 - 0.81) * h;
      const length = r * (1 - 0.187 * j);
      const shade = j < 2 ? 1 : 2;
      const width = length * (0.61 + rand() * 0.17);
      add(0, tier, 0, length, h * 0.225, width, shade);
      add(0, tier + 0.041, 0, width, h * 0.217, length, j === 4 ? 3 : shade);
      if (j > 0 && j < 4) add(length * 0.33, tier + h * 0.186, 0, length * 0.53, h * 0.087, width * 0.83, j === 1 ? 2 : 3);
    }
    add(0, y + 0.94 * h, 0, r * 0.144, h * 0.14, r * 0.144, 3);
  } else {
    const swap = rand() > 0.5 ? -1 : 1;
    // Stepped forks meet the dark underside of the crown.
    for (const side of [-1, 1]) {
      const c = y - h * (side < 0 ? 0.96 : 0.8);
      add(side * r * 0.26, c, 0, r * 0.32, girth * 0.7, girth * 0.79, 0);
      add(side * r * 0.54, c + h * 0.24, 0, girth * 0.71, h * 0.31, girth * 0.7, 0);
    }
    add(0, y - 0.46 * h, 0, r * 0.66, h * 0.32, r * 0.63, 1);
    add(0, y - 0.09 * h, 0, r * 0.79, h * 0.54, r * 0.75, 2);
    for (let j = 0; j < 4; j++) {
      const size = 0.68 + rand() * 0.08;
      const u = (rand() - 0.5) * 0.67;
      const v = (j < 2 ? (j ? 1 : -1) * swap : (j === 2 ? -1 : 1)) * size;
      const c = y + h * (rand() * 0.35 - 0.27);
      const x = r * (j < 2 ? v : u), z = r * (j < 2 ? u : v);
      const w = r * (j < 2 ? 0.34 : 0.45), d = r * (j < 2 ? 0.45 : 0.34);
      add(x, c, z, w, h * 0.4, d, j === 1 ? 1 : 2);
      if (j !== 2) add(x - r * u * 0.18, c + h * 0.42, z, w * 0.91, h * 0.13, d * 0.88, j === 1 ? 2 : 3);
    }
    add(r * 0.13 * swap, y + h * 0.48, 0, r * 0.56, h * 0.29, r * 0.62, 2);
    add(r * 0.16 * swap, y + h * 0.82, -0.1 * r, r * 0.46, h * 0.18, r * 0.37, 3);
  }
  return pieces;
}

const name = (species: ParkSpecies, tone: number) => 'park_' + species + '_' + tone;

/** Add the result to shared.blocks once. Pass just the species used by the scene. */
export function parkBlocks(species: readonly ParkSpecies[] = Object.keys(parkPalette) as ParkSpecies[]) {
  const blocks: Record<string, BlockDefinition> = {};
  for (const kind of species) {
    parkPalette[kind].forEach((color, i) => {
      blocks[name(kind, i)] = { texture: { color, noise: i ? 0.085 : 0.065, scale: i ? 4 : 6 } };
    });
  }
  return blocks;
}

/** A non-solid, quarter-metre model for scenery or props. Specify four existing
 * block names in palette order to use your own art without parkBlocks(). */
export function parkTree(form: TreeForm = {}, blocks?: readonly [BlockRef, BlockRef, BlockRef, BlockRef]) {
  const species = form.species ?? 'oak';
  const parts = parkLimbs(form);
  const extent = Math.max(...parts.map(p => Math.max(Math.abs(p.x) + p.w, Math.abs(p.z) + p.d, p.y + p.h)));
  const step = Math.max(0.25, extent / 54);
  const radius = Math.ceil(Math.max(...parts.map(p => Math.max(Math.abs(p.x) + p.w, Math.abs(p.z) + p.d))) / step);
  const b = Blueprint.centered(0, 0, radius, -1, Math.ceil(extent / step));
  const round = (n: number) => Math.round(n / step);
  for (const p of parts) {
    b.fill({ x: round(p.x - p.w), y: Math.max(-1, round(p.y - p.h)), z: round(p.z - p.d) },
      { x: round(p.x + p.w), y: round(p.y + p.h), z: round(p.z + p.d) }, blocks?.[p.tone] ?? name(species, p.tone));
  }
  return { blueprint: b, pivot: { x: 0.5, y: 0, z: 0.5 }, scale: step };
}
