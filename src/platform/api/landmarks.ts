import { Blueprint } from './blueprint';
import type { Vec3 } from './types';

/** Colours are standard block names so a build can mix these with its own structures. */
export type Canopy = 'spring' | 'maple' | 'blossom' | 'pine';
const leaves: Record<Canopy, string[]> = {
  spring: ['cyan_concrete', 'green_concrete', 'lime_concrete', 'birch_leaves'],
  maple: ['red_concrete', 'orange_concrete', 'yellow_concrete', 'yellow_wool'],
  blossom: ['magenta_concrete', 'pink_concrete', 'pink_concrete', 'white_wool'],
  pine: ['spruce_leaves', 'cyan_concrete', 'green_concrete', 'spruce_leaves'],
};

/** A knotted trunk and offset masses of foliage. `at` is the first block above the ground. */
function tree(at: Vec3, season: Canopy = 'spring', mirror = false): Blueprint {
  const b = Blueprint.centered(0, 0, 6, 0, 11);
  const palette = leaves[season];
  const branch = 'spruce_log';
  const sign = mirror ? -1 : 1;
  b.fill({ x: 0, y: 0, z: 0 }, { x: 0, y: 6, z: 0 }, branch);
  for (const s of [-1, 1]) {
    b.set(s, 0, 0, branch);
    const y = s < 0 ? 3 : 4;
    b.set(s * sign, y, 0, branch)
      .set(s * sign, y + 1, 0, branch)
      .set(s * sign * 2, y + 1, 0, branch);
    b.set(s * sign * 2, y + 2, 0, branch);
    b.set(0, 0, s, branch);
  }
  function crown(cx: number, cy: number, cz: number, radius: number, top: boolean) {
    for (let y = -1; y <= 2; y++) {
      const r = radius - (y === 2 ? 1 : 0);
      for (let z = -r; z <= r; z++)
        for (let x = -r; x <= r; x++) {
          if (Math.abs(x) + Math.abs(z) > r * 2 - 1) continue;
          const edge = Math.abs(x) === r || Math.abs(z) === r;
          const hash = Math.abs(x * 13 + cy * 5 + z * 3 + y * 11);
          if (edge && hash % 11 === 0 && y !== 0) continue;
          let tone = y < 0 ? 0 : y === 0 ? 1 : y === 1 ? 2 : 3;
          if (!top && y === 2 && hash % 3 !== 0) tone = 2;
          if (edge && y === 1 && hash % 4 === 0) tone = 1;
          b.set((x + cx) * sign, cy + y, cz + z, palette[tone]);
        }
    }
  }
  crown(-3, 6, 0, 2, false);
  crown(2, 7, -1, 2, false);
  crown(0, 7, 2, 2, false);
  crown(-1, 9, -1, 2, true);
  return b.moved(at);
}

/** A tapered island, with a grass lip and bands of rock. `at` is the centre of the top layer. */
function island(at: Vec3, radius = 5): Blueprint {
  const r = Math.max(3, Math.min(10, Math.round(radius)));
  const b = Blueprint.centered(0, 0, r, -r - 5, 1);
  for (let z = -r; z <= r; z++)
    for (let x = -r; x <= r; x++) {
      const rough = Math.abs(17 * x + 41 * z + 3 * x * z);
      const d = Math.hypot(x, z);
      if (d > r + 0.6 - (rough % 5) * 0.21) continue;
      const depth = 2 + Math.floor((r - d) * 1.14) + (rough % 3);
      for (let h = 0; h <= depth; h++) {
        const mat =
          h === 0
            ? 'grass_block'
            : h === 1
              ? 'dirt'
              : h === depth
                ? 'deepslate'
                : h > depth * 0.67
                  ? 'gray_concrete'
                  : rough % 4 === 0
                    ? 'andesite'
                    : 'stone';
        b.set(x, -h, z, mat);
      }
      if (d > r - 1.4) {
        if (rough % 3 === 0) b.set(x, 1, z, rough % 2 === 0 ? 'dandelion' : 'short_grass');
        if (rough % 5 === 0) for (let j = 1; j <= 2 + (rough % 4); j++) b.set(x, -j, z, j === 1 ? 'lime_concrete' : 'oak_leaves');
      }
    }
  return b.moved(at);
}

export type BalloonColor = 'coral' | 'lagoon' | 'orchid' | 'honey';
const sails: Record<BalloonColor, string[]> = {
  coral: ['red_concrete', 'orange_concrete', 'white_concrete'],
  lagoon: ['blue_concrete', 'cyan_concrete', 'white_concrete'],
  orchid: ['purple_concrete', 'magenta_concrete', 'pink_concrete'],
  honey: ['orange_concrete', 'yellow_concrete', 'white_wool'],
};

/** A striped hot-air balloon. `at` is the bottom of its basket. Keep it clear of player routes. */
function balloon(at: Vec3, color: BalloonColor = 'coral'): Blueprint {
  const b = Blueprint.centered(0, 0, 6, 0, 20);
  const [dark, bright, cloth] = sails[color];
  const radii = [1.6, 2.45, 3.35, 4.4, 5.1, 5.7, 6.1, 6.3, 6.3, 5.9, 5.3, 4.5, 3.2, 1.6];
  for (let i = 0; i < radii.length; i++) {
    const r = radii[i];
    for (let x = -6; x <= 6; x++)
      for (let z = -6; z <= 6; z++) {
        const d = Math.hypot(x, z);
        if (d > r) continue;
        const gore = Math.floor((Math.atan2(x, z) / Math.PI + 1) * 5 + 0.5);
        const stripe = gore % 2 === 0 ? cloth : gore % 4 === 1 ? bright : dark;
        const fabric = i === 0 || i === 13 ? dark : i === 3 || i === 11 ? bright : i === 4 ? dark : stripe;
        b.set(x, i + 6, z, fabric);
      }
  }
  for (const x of [-2, 2]) for (const z of [-2, 2]) b.fill({ x, y: 1, z }, { x, y: 8, z }, 'spruce_log');
  b.fill({ x: -1, y: 0, z: -1 }, { x: 1, y: 0, z: 1 }, 'spruce_planks');
  b.fill({ x: -2, y: 1, z: -2 }, { x: 2, y: 1, z: 2 }, 'oak_planks');
  b.fill({ x: -2, y: 2, z: -2 }, { x: 2, y: 2, z: 2 }, 'spruce_planks');
  b.set(0, 5, 0, 'glowstone').set(0, 19, 0, 'yellow_concrete');
  return b.moved(at);
}

/** Reusable scenery made entirely of standard blocks. No imported files or per-frame scripts. */
export const Landmarks = { tree, island, balloon };
