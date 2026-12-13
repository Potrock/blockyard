import type { BlockDefinition } from '@platform';
import { arenaPaint } from '@platform/art';

/**
 * The arena's own blocks, painted in code: the maple floor and its darker stain past the lines,
 * the stands' seats and the crowd in them (fans in team colours, some on their feet with their arms
 * up), the padded walls round the floor, the glowing ad boards along them, the balcony signs.
 */

/** A steady pseudo-random number in [0, 1) for a pixel (and a seed). */
function rnd(x: number, y: number, k = 0): number {
  let h = Math.imul(x + 31, 374761393) + Math.imul(y + 17, 668265263) + Math.imul(k + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length) % list.length];

/** Planks running across the block, 4 pixels wide, their ends staggered, a seam between rows. */
function planks(woods: readonly string[], seam: string, k: number) {
  return (x: number, y: number): string => {
    const row = y >> 2;
    const shift = Math.floor(rnd(row, 0, k) * 16);
    const along = (x + shift) % 16;
    if ((y & 3) === 3) return seam;
    if (along === 0 && rnd(row, 1, k) < 0.7) return seam;
    // Each plank its own shade; a little grain along it.
    const plank = pick(woods, rnd(row, Math.floor((x + shift) / 16), k + 2));
    return rnd(x, y, k + 5) < 0.08 ? woods[0] : plank;
  };
}

const MAPLE = ['#e2b47b', '#d9a86c', '#dcab70', '#e6bb84', '#d4a265'];
const STAIN = ['#9a5530', '#8f4c2a', '#a35d36', '#86462a'];

const paint = arenaPaint(['#ff8234', '#bd3c25'], ['#508cf1', '#294ba8']);
export const stands = paint.stands('jam', 'JAM');

/** The arena's blocks, by name (the shared definition's `blocks`). */
export const BLOCKS: Record<string, BlockDefinition> = {
  jam_maple: { label: 'Maple Floor', texture: { top: { paint: planks(MAPLE, '#b98a52', 1) }, all: { color: '#b98a52' } }, breakable: false },
  jam_stain: { label: 'Stained Floor', texture: { top: { paint: planks(STAIN, '#6d3820', 3) }, all: { color: '#6d3820' } }, breakable: false },
  jam_seat: { label: 'Seat', texture: { top: { color: '#2a2e44', noise: 0.08 }, all: { color: '#21365a', noise: 0.06 } }, breakable: false, picker: false },
  jam_concrete: { label: 'Arena Concrete', texture: { color: ['#3a3d4c', '#363948', '#3e4150'], noise: 0.1, scale: 3 }, breakable: false, picker: false },
  jam_pad: paint.padding,
  jam_ad_orange: paint.screen('chevron'),
  jam_ad_blue: paint.screen('cube'),
  jam_ad_gold: paint.screen('diamond'),
  jam_light: { label: 'Arena Light', texture: { color: ['#fffbe8', '#fff6d6'], noise: 0.05 }, light: 15, glow: 1, breakable: false, picker: false },
  /** An invisible wall over the boards: everyone stays on the floor, the ball too (it has its own walls). */
  jam_barrier: { label: 'Barrier', transparency: 'invisible', breakable: false, picker: false },
  jam_steel: { label: 'Rafter', texture: { color: ['#4b4f5e', '#565a6b'], noise: 0.12, scale: 2 }, breakable: false, picker: false },
  ...stands.blocks,
};
