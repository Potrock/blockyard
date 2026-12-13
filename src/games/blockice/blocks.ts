import type { BlockDefinition } from '@platform';
import { arenaPaint } from '@platform/art';

/**
 * The arena's own blocks, painted in code: the ice and the rubber walkway round the boards, the
 * stands' seats and the crowd in them (fans in team sweaters, some on their feet with
 * their arms up, toques and all), the glowing ad boards, the balcony signs.
 */

/** A steady pseudo-random number in [0, 1) for a pixel (and a seed). */
function rnd(x: number, y: number, k = 0): number {
  let h = Math.imul(x + 31, 374761393) + Math.imul(y + 17, 668265263) + Math.imul(k + 7, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ice: white with a blue cast, skate scratches across it. */
function ice(k: number) {
  return (x: number, y: number): string => {
    const r = rnd(x, y, k);
    // A scratch: a short run along a diagonal.
    const d = (x + y * 2 + Math.floor(rnd(Math.floor((x - y) / 5), 0, k + 1) * 9)) % 11;
    if (d === 0 && rnd(x >> 2, y >> 2, k + 2) < 0.5) return '#d6e4ee';
    return r < 0.12 ? '#e9f2f8' : r < 0.2 ? '#f6fbfe' : '#eef5fa';
  };
}

const paint = arenaPaint(['#48cadf', '#2377ac'], ['#d64b65', '#a62654'], true);
export const stands = paint.stands('ice', 'ICE');

/** The arena's blocks, by name (the shared definition's `blocks`). */
export const BLOCKS: Record<string, BlockDefinition> = {
  ice_sheet: { label: 'Ice', texture: { top: { paint: ice(1) }, all: { color: '#cfe2ee' } }, breakable: false },
  ice_mat: { label: 'Rubber Mat', texture: { top: { color: ['#23262f', '#262a33', '#20232b'], noise: 0.12, scale: 2 }, all: { color: '#1c1f27' } }, breakable: false, picker: false },
  ice_seat: { label: 'Seat', texture: { top: { color: '#2a2e44', noise: 0.08 }, all: { color: '#21365a', noise: 0.06 } }, breakable: false, picker: false },
  ice_concrete: { label: 'Arena Concrete', texture: { color: ['#3a3d4c', '#363948', '#3e4150'], noise: 0.1, scale: 3 }, breakable: false, picker: false },
  ice_wall: paint.padding,
  ice_ad_blue: paint.screen('chevron'),
  ice_ad_red: paint.screen('cube'),
  ice_ad_gold: paint.screen('diamond'),
  /** An invisible wall round the boards: everyone stays in (the skating keeps them off the boards; this is behind it). */
  ice_barrier: { label: 'Barrier', transparency: 'invisible', breakable: false, picker: false },
  ...stands.blocks,
};
