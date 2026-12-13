import type { BlockDefinition, BlockTexture } from '@platform';
import { artDirection, type ArtFinish } from '../direction';

type Colors = [string, string, string, string];
function shingles([shadow, lower, base, rim]: Colors): BlockTexture {
  return {
    paint(x, y) {
      const u = (x + (y < 8 ? 0 : 4)) % 8;
      const v = (y + (u === 0 || u === 7 ? 2 : u === 1 || u === 6 ? 1 : 0)) % 8;
      return v === 0 ? shadow : v === 1 || u === 7 ? lower : u === 1 || v === 7 ? rim : base;
    },
  };
}

function boards([shadow, lower, base, rim]: Colors): BlockTexture {
  return {
    paint(x, y) {
      const i = y % 8;
      const offset = (y < 8 ? 4 : 12);
      if (!i || (x === offset && i === 4)) return shadow;
      if (i === 1 || (x === offset && i === 5)) return rim;
      const stripe = (x + i * i + offset) % 19;
      return i === 7 || (i === 4 && stripe < 8) ? lower : stripe < 5 ? rim : base;
    },
  };
}

const casement: BlockTexture = {
  paint(x, y) {
    const u = Math.min(x, 15 - x), v = Math.min(y, 15 - y);
    if (u === 0 || v === 0) return '#362132';
    if (u === 1 || v === 1) return u === 1 && x > 7 || y === 14 ? '#965332' : '#ffd992';
    if (u === 2 || v === 2 || u === 7 || v === 7) return '#60363a';
    if ((x + y) % 13 <= 1) return '#fff9ca';
    return y < 6 ? '#f5a83f' : '#ffdf83';
  },
};
const lantern: BlockDefinition['boxes'] = [
  [3, 1, 3, 13, 4, 13], [4, 4, 4, 12, 13, 12], [3, 13, 3, 13, 15, 13], [7, 15, 7, 9, 16, 9],
];

/** A collection of compatible blocks. Access by name when building your own settlement. */
export function coastalBlocks(finish: ArtFinish = 'Harbor'): Record<string, BlockDefinition> {
  const { tile, colors } = artDirection(finish);
  const deck = boards(['#975638', '#b87343', '#dd9959', '#eeb679']);
  const cedar = boards(['#523036', '#703c37', '#904c32', '#ac623c']);
  const canvas = tile('canvas', '#fff0c9');
  const glow = tile('lamp', '#ffbe50');
  const awning: BlockDefinition['boxes'] = [[0, 9, 0, 16, 13, 16], [0, 5, 13, 16, 9, 16]];
  const counter: BlockDefinition['boxes'] = [
    [0, 13, 0, 16, 16, 16], [1, 0, 12, 4, 13, 15], [12, 0, 1, 15, 13, 4], [1, 0, 1, 4, 13, 4], [12, 0, 12, 15, 13, 15],
  ];
  return {
    shell_sand: { texture: { color: ['#f8d48f', '#ffdca1', '#f6ca83'], scale: 6, noise: 0.05 } },
    island_turf: { texture: { top: { color: ['#96c84b', '#8ac249', '#a7d34e'], noise: 0.05, scale: 5 }, all: { color: '#8eb73e', noise: 0.07 } } },
    plum_rock: { texture: { color: ['#65516b', '#574863', '#493e58'], noise: 0.065, scale: 6 } },
    reef_rock: { texture: { color: ['#a87765', '#9a655b', '#b28265'], noise: 0.075, scale: 5 } },
    reef_rim: { texture: { color: ['#ebaa6f', '#e99e61'], noise: 0.07, scale: 5 } },
    salt_stone: { texture: tile('paver', '#ffc981') },
    path_tile: { texture: tile('paver', '#f8dc9b') },
    path_star: { texture: tile('enamel', 'trim', 'star') },
    jetty: { texture: deck },
    cedar: { texture: cedar },
    caulk: { texture: { color: '#492f3a', scale: 5, noise: 0.08 } },
    pillar: { texture: cedar, boxes: [[3, 0, 3, 13, 16, 13]] },
    railing: { shape: 'fence', texture: cedar },
    raised_table: { boxes: counter, texture: deck },
    pole: { texture: deck, shape: 'post' },
    rope_ladder: {
      texture: { paint: (x, y) => x === 2 || x === 13 ? '#f4c574' : x < 3 || x > 12 || y % 5 > 1 ? null : '#a86536' },
      boxes: [[0, 0, 13, 16, 16, 16]], climbable: true, transparency: 'cutout', facing: true,
    },
    bell: { texture: glow, boxes: lantern, light: 13, glow: 0.36 },
    sol: { texture: glow, light: 14, glow: 0.52 },
    shutter: { texture: boards(['#103a51', '#116072', colors.trim, '#48bbc0']) },
    mango: { texture: { color: '#f8a349', scale: 5, noise: 0.045 } },
    limewash: { texture: { color: '#ffedcb', scale: 5, noise: 0.036 } },
    seafoam: { texture: { color: '#72d0bd', scale: 5, noise: 0.04 } },
    hibiscus: { texture: { color: '#ee5140', scale: 5, noise: 0.046 } },
    sun_tile: { texture: shingles(['#913335', '#b93c2b', '#e75025', '#f87f30']) },
    tide_tile: { texture: shingles(['#193355', '#19536d', colors.trim, '#56bbbd']) },
    dusk_tile: { texture: shingles(['#522038', '#732644', '#a43155', '#dd4c5c']) },
    blue_canvas: { texture: tile('canvas', 'trim') },
    red_canvas: { texture: tile('canvas', '#e5302f') },
    sailcloth: { texture: canvas },
    canopy_white: { texture: canvas, boxes: awning },
    canopy_red: { texture: tile('canvas', '#ef4837'), boxes: awning },
    canopy_blue: { texture: tile('canvas', 'trim'), boxes: awning },
    casement: { texture: casement, light: 8, glow: 0.13 },
    brass: { texture: tile('gem', 'metal') },
    inkwell: { texture: tile('canvas', 'ink') },
    palm_bark: { texture: boards(['#623335', '#8b4e38', '#b56c38', '#c68146']) },
    palm_shade: { texture: tile('leaves', '#127963') },
    frond: { texture: tile('leaves', '#43aa56') },
    bud: { texture: tile('leaves', '#95cc43') },
    petals: { texture: tile('leaves', '#ed6386') },
    lagoon_gem: { texture: tile('gem', '#34e8dc'), glow: 0.2, light: 9 },
    deep_gem: { texture: tile('gem', '#18587a') },
    sea_glass: { texture: { color: '#26b6cd', noise: 0.05 }, glow: 0.06 },
    spray: { texture: { color: '#d7fff6', noise: 0.045 }, glow: 0.06 },
    sunset_crystal: { texture: tile('gem', '#ff7240'), glow: 0.4, light: 10 },
  };
}
