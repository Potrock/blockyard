import type { BlockDefinition } from '@platform';
import { artDirection } from '../direction';
import { surfaces, type LandKind, type Surface } from './settings';

export type LandTheme = 'meadow' | 'canyon' | 'midnight';
const meadow = {
  beam: 0x633429,
  roof: 0xcc4634,
  wall: 0xffe1b2,
  window: 0xffb651,
  turf: 0x91c651,
  fern: 0x58aa56,
  sand: 0xffdf95,
  clay: 0xcc6952,
  stone: 0x867a8a,
  snow: 0xe4f4ff,
  trail: 0xdbab68,
  paving: 0xf6dca8,
  timber: 0xb55e38,
  earth: 0x945438,
  rock: 0x695f78,
  reed: 0x387f4c,
  bark: 0x63352d,
  leaf: 0x379b52,
  tip: 0x7cc645,
  bloom: 0xff7d99,
  flower: 0xffbac8,
  water: 0x40c9ce,
  deep: 0x368abd,
};
export type LandColors = typeof meadow;
export function landscapeColors(preset: LandKind, theme: LandTheme): LandColors {
  const colors = { ...meadow };
  if (preset === 'coast') Object.assign(colors, { turf: 0x9ece4e, fern: 0x52be64, rock: 0x825361, water: 0x33d8cb, deep: 0x1da5c0 });
  if (preset === 'peaks')
    Object.assign(colors, { turf: 0x76b892, fern: 0x53a384, stone: 0x697793, rock: 0x525a76, leaf: 0x1b8272, tip: 0x5eb49a });
  if (theme === 'canyon')
    Object.assign(colors, {
      turf: 0xe2b85c,
      fern: 0xd79343,
      stone: 0xb56754,
      rock: 0x804b59,
      leaf: 0xea6430,
      tip: 0xffab37,
      reed: 0xab462d,
      bloom: 0xd84335,
      flower: 0xfa8552,
    });
  if (theme === 'midnight')
    Object.assign(colors, {
      turf: 0x589b95,
      fern: 0x458983,
      stone: 0x6c6394,
      rock: 0x453d72,
      water: 0x319bbb,
      deep: 0x34498a,
      leaf: 0x3d75a6,
      tip: 0x4ec1b6,
      reed: 0x315378,
      bloom: 0xb568de,
      flower: 0xf88fc9,
    });
  return colors;
}
export const colorHex = (c: number): `#${string}` => ('#' + c.toString(16).padStart(6, '0')) as `#${string}`;
type Paint = (x: number, y: number) => string;
const variation = (color: number, d: number) => {
  const channel = (shift: number) => Math.min(255, Math.max(0, ((color >> shift) & 255) + d));
  return colorHex((channel(16) << 16) | (channel(8) << 8) | channel(0));
};
function stipple(color: number, pattern: 'tuft' | 'grain' | 'strata' | 'bark' | 'leaf'): Paint {
  const tones = [-22, -10, -4, 1, 9, 17, 29].map((v) => variation(color, v));
  return (x, y) => {
    const bx = Math.floor(x / (pattern === 'bark' ? 3 : 2)),
      by = Math.floor(y / (pattern === 'bark' ? 6 : 2));
    const n = (Math.imul(bx + 19, 29) ^ Math.imul(by + 4, 71) ^ Math.imul(bx * by, 3)) % 47;
    const r = ((x * 75) ^ (y * 127)) % 31;
    if (pattern === 'tuft' && ((x === 6 && y === 4) || (x === 7 && y === 5) || (x === 9 && y === 4))) return tones[5];
    if (pattern === 'strata' && (y === 3 || y === 11) && n < 9) return tones[0];
    if (pattern === 'grain' && r === 2) return tones[5];
    if (pattern === 'leaf' && (x + 2 * y) % 9 === 4 && n < 32) return tones[6];
    if (pattern === 'bark' && (x % 5 === 1 || x === 13) && n < 36) return tones[0];
    return tones[n <= 2 ? 1 : n < 14 ? 2 : n > 39 ? 4 : n > 37 ? 5 : 3];
  };
}
export const landKey = (name: keyof LandColors) => 'vale_' + name;
export function landscapeTiles(c: LandColors) {
  const { tile } = artDirection('Garden');
  const tiles: Record<string, Paint> = {};
  for (const key of Object.keys(c) as (keyof LandColors)[]) {
    const kind = key === 'paving' ? 'paver' : key === 'timber' || key === 'beam' ? 'timber' : undefined;
    tiles[landKey(key)] = kind
      ? tile(kind, colorHex(c[key])).paint
      : stipple(
          c[key],
          key === 'turf' || key === 'fern'
            ? 'tuft'
            : key === 'rock' || key === 'stone' || key === 'clay'
              ? 'strata'
              : key === 'bark'
                ? 'bark'
                : ['tip', 'leaf', 'bloom', 'flower', 'reed'].includes(key)
                  ? 'leaf'
                  : 'grain',
        );
  }
  tiles.vale_roof = (x, y) => {
    const row = Math.floor(y / 4),
      u = (x + (row % 2) * 4) % 8;
    const c0 = (x + (row % 2) * 4) % 16 < 8 ? c.roof : 0xd35835;
    return variation(c0, y % 4 === 3 ? -41 : u === 7 ? -28 : y % 4 === 0 ? 20 : 0);
  };
  tiles.vale_window = (x, y) => {
    if (x === 0 || x === 15 || y === 0 || y === 15) return colorHex(c.beam);
    if (x === 7 || x === 8 || y === 7 || y === 8) return '#9d5131';
    return variation(c.window, y < 4 ? 49 : y < 10 ? 25 : 0);
  };
  return tiles;
}
const flowers = [
  '.......a........',
  '......aaa.......',
  '.....aaya.......',
  '......aa..aa....',
  '.......s.aya....',
  '...aa..s..a.....',
  '..aya..s.s......',
  '...a.s.ss..g....',
  '....ss.s..gg....',
  '...g..ss.g......',
  '...gggsggg..g...',
  'g...ggsgg..gg...',
  'gg..gsssggg.....',
  '.ggggssggg......',
  '..ggggsgg.......',
  '....ggsg........',
];
export function landscapeBlocks(c: LandColors) {
  const tiles = landscapeTiles(c);
  const def: Record<string, BlockDefinition> = {};
  for (const [id, paint] of Object.entries(tiles)) {
    const name = id.slice(5) as keyof LandColors;
    if (name === 'water' || name === 'deep') continue;
    const label = Object.hasOwn(surfaces, name) ? surfaces[name as Surface] : name[0].toUpperCase() + name.slice(1);
    const grassy = name === 'turf' || name === 'fern';
    const side = grassy ? (x: number, y: number) => (y < 3 + ((x * 23) % 4) && y < 5 ? paint(x, y) : tiles.vale_earth(x, y)) : paint;
    def[id] = { label, texture: grassy ? { top: { paint }, side: { paint: side }, bottom: { paint: tiles.vale_earth } } : { paint } };
  }
  for (const [name, color] of [
    ['rose', c.bloom],
    ['honey', 0xffb432],
    ['ice', 0xe6f3ff],
  ] as const) {
    def['vale_' + name] = {
      label: name + ' flower',
      shape: 'cross',
      texture: {
        paint: (x, y) => {
          const a = flowers[y]?.[x];
          return a === 'a' ? colorHex(color) : a === 'y' ? '#fff5ad' : a === 'g' ? colorHex(c.reed) : a === 's' ? '#529041' : null;
        },
      },
    };
  }
  Object.assign(def.vale_window, { light: 11, glow: 0.37 });
  def.vale_frame = { label: 'Landmark', transparency: 'invisible', solid: true, picker: false, breakable: false };
  return def;
}
