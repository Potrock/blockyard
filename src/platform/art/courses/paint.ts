import { artDirection } from '../direction';
import type { BlockDefinition } from '@platform';
import type { CoursePlan } from './plan';

const palettes = {
  meadow: {
    ink: 0x24384a,
    hull: 0x135155,
    paint: 0x0d8b7b,
    light: 0xfff2c9,
    gold: 0xffae37,
    edge: 0x8ce7ae,
    tile: 0xe9bd7f,
    stone: 0xbf8052,
    field: 0x8dbe44,
    leaf: 0x378043,
    bloom: 0xe83f66,
  },
  canyon: {
    ink: 0x302239,
    hull: 0x184966,
    paint: 0xe64820,
    light: 0xfff2c4,
    gold: 0xffb225,
    edge: 0x39e2e7,
    tile: 0xffc780,
    stone: 0xd66534,
    field: 0xd39844,
    leaf: 0x49733f,
    bloom: 0xe03b44,
  },
  midnight: {
    ink: 0x181939,
    hull: 0x303064,
    paint: 0x5c3eaf,
    light: 0xffedca,
    gold: 0xffb949,
    edge: 0x3fffea,
    tile: 0x6371b8,
    stone: 0x40549a,
    field: 0x409694,
    leaf: 0x215678,
    bloom: 0xec5e93,
  },
};

export type CoursePaint = (typeof palettes)['meadow'];
export function courseColors({ theme, options }: Pick<CoursePlan, 'theme'> & Partial<Pick<CoursePlan, 'options'>>): CoursePaint {
  const colors = { ...palettes[theme] };
  for (const k of Object.keys(colors) as (keyof CoursePaint)[]) {
    const value = options?.palette?.[k];
    if (value !== undefined) colors[k] = parseInt(value.slice(1), 16);
  }
  return colors;
}
const hex = (rgb: number): `#${string}` => ('#' + rgb.toString(16).padStart(6, '0')) as `#${string}`;

export function courseTiles(plan: CoursePlan) {
  const p = courseColors(plan);
  const { tile } = artDirection(plan.theme === 'midnight' ? 'Midnight' : plan.theme === 'canyon' ? 'Ember' : 'Garden', {
    ink: hex(p.ink),
    light: hex(p.light),
    metal: hex(p.gold),
    accent: hex(p.bloom),
  });
  const bright = hex(p.light),
    amber = hex(p.gold),
    blue = hex(p.edge),
    dark = hex(p.ink);
  const road = (x: number, y: number) => {
    const h = (Math.imul(x + 3, 37) ^ Math.imul(y, 161)) % 43;
    return h < 3 ? '#5d5661' : h < 8 ? '#353945' : h > 39 ? '#4d4854' : '#42424e';
  };
  const pad = tile('gem', hex(p.hull)).paint;
  return {
    by_walk: tile('paver', hex(p.tile)).paint,
    by_turf: (x: number, y: number) => {
      const n = (((x >> 1) * 17) ^ (Math.floor(y * 0.7) * 7) ^ ((x * y) % 4)) % 37;
      const change = n < 5 ? 9 : n < 11 ? -12 : n > 34 ? 16 : 0;
      const channel = (shift: number) => Math.min(255, Math.max(0, ((p.field >> shift) & 255) + change));
      return hex((channel(16) << 16) | (channel(8) << 8) | channel(0));
    },
    by_road: road,
    by_arrow: (x: number, y: number) => {
      const d = 15 - y - Math.min(Math.abs(7 - x), Math.abs(8 - x));
      return x < 2 || x > 13 ? road(x, y) : (d >= 3 && d <= 5) || (d >= 8 && d <= 10) ? bright : road(x, y);
    },
    by_trim: tile('enamel', hex(p.paint), 'wings').paint,
    by_paint: tile('canvas', hex(p.paint)).paint,
    by_white: tile('canvas', hex(p.light)).paint,
    by_brick: tile('timber', hex(p.stone)).paint,
    by_hull: tile('paver', hex(p.hull)).paint,
    by_wall: tile('enamel', hex(p.paint), 'wings').paint,
    by_post: tile('timber', plan.kind === 'hunt' ? '#7d3827' : hex(p.hull)).paint,
    by_bark: tile('timber', '#5d3426').paint,
    by_hedge: tile('leaves', hex(p.leaf)).paint,
    by_heart: tile('enamel', hex(p.bloom), 'heart').paint,
    by_edge: tile('gem', blue).paint,
    by_ring: tile('paver', hex(p.hull)).paint,
    by_pad: (x: number, y: number) => {
      const a = Math.abs(x - 7.5),
        b = Math.abs(y - 7.5);
      const v = Math.max(a, b);
      if (v > 6) return dark;
      if (v > 5) return amber;
      if (a + b < 4) return bright;
      if (a + b <= 5) return blue;
      return pad(x, y);
    },
  };
}

/** Supply only the tiles in use, leaving room for the creator's own blocks. */
export function courseBlocks(plan: CoursePlan) {
  const tiles: Record<string, (x: number, y: number) => string> = courseTiles(plan);
  const blocks: Record<string, BlockDefinition> = {};
  for (const [, , , , , , name] of plan.boxes) {
    if (!Object.hasOwn(tiles, name) || blocks[name]) continue;
    const lit = name === 'by_pad' || name === 'by_heart' || name === 'by_edge';
    blocks[name] = { texture: { paint: tiles[name] }, ...(lit ? { light: 10, glow: name === 'by_edge' ? 0.18 : 0.24 } : {}) };
  }
  return blocks;
}
