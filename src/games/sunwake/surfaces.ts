import type { BlockDefinition, BlockTexture, Blueprint } from '@platform';

type Catalog = Record<string, BlockDefinition>;
const timber = (color: string, line: string, rim: string): BlockTexture => ({
  paint(x, y) {
    if (y % 8 === 0) return line;
    if (y % 8 === 1 || (y % 8 === 4 && (x === 3 || x === 12))) return rim;
    return color;
  },
});
const finishCoat = (color: string, noise = 0.027) => ({ color, noise, scale: 5 });
const star: BlockTexture = {
  paint(x, y) {
    const a = Math.abs(x - 7.5),
      b = Math.abs(y - 7.5);
    if (a + b <= 2) return '#fff4bf';
    if (Math.min(a, b) * 2.35 + Math.max(a, b) <= 7.9) return a > b ? '#ffda76' : '#fcb54b';
    if (a === 7.5 || b === 7.5) return '#d89343';
    return '#145875';
  },
};

// Invisible variants keep the actual boxes under the architecture. They are
// separate from the materials used on the replicated block models.
const variants: Record<string, string> = {
  air: 'air',
  bell: 'lit_cage',
  sol: 'sun_core',
  casement: 'lit_pane',
  lagoon_gem: 'tide_glow',
  sunset_crystal: 'lava_glow',
  pillar: 'post_core',
  pole: 'thin_core',
  railing: 'fence_core',
  raised_table: 'table_core',
  canopy_white: 'eave_core',
  canopy_red: 'eave_core',
  canopy_blue: 'eave_core',
  poppy: 'bud_core',
  dandelion: 'bud_core',
};

export function conceal(b: Blueprint, test?: (x: number, y: number, z: number, id: string) => boolean) {
  b.forEach((x, y, z, block) => {
    if (typeof block !== 'string' || block.startsWith('rope_ladder') || block === 'air') return;
    if (!test || test(x, y, z, block)) b.set(x, y, z, variants[block] ?? 'stone_core');
  });
  return b;
}

export function finish(c: Catalog): Catalog {
  const hidden = (id?: string): BlockDefinition => ({ ...(id && c[id]), transparency: 'invisible', texture: undefined });
  const deck = timber('#dd9b5e', '#b87646', '#f2b675');
  const cedar = timber('#874631', '#683629', '#a45e3b');
  const ochre = finishCoat('#f6d28d', 0.042);
  const sand = { color: ['#f8dca1', '#ffdfa4', '#f5d6a1'], noise: 0.033, scale: 5 };
  return {
    ...c,
    stone_core: hidden(),
    lit_cage: hidden('bell'),
    sun_core: hidden('sol'),
    lit_pane: hidden('casement'),
    tide_glow: hidden('lagoon_gem'),
    lava_glow: hidden('sunset_crystal'),
    post_core: hidden('pillar'),
    thin_core: hidden('pole'),
    fence_core: hidden('railing'),
    table_core: hidden('raised_table'),
    eave_core: hidden('canopy_white'),
    bud_core: { ...hidden(), solid: false, shape: 'cross' },
    shell_sand: {
      texture: {
        top: sand,
        side: {
          paint(x, y) {
            const hem = 4 + [0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0][x];
            if (y < hem) return '#ffdfaa';
            if (y === hem || (x === 6 && y === 10)) return '#f4cd8c';
            return y < 13 ? '#efc787' : '#e3b780';
          },
        },
        bottom: ochre,
      },
    },
    island_turf: {
      texture: {
        top: { color: ['#94bd42', '#9ec842', '#8dba49'], noise: 0.051, scale: 6 },
        side: {
          paint: (x, y) =>
            y < [5, 4, 5, 5, 6, 6, 6, 5][x % 8] ? '#86b63e' : y < 7 ? '#6c9639' : y < 12 ? '#c99d69' : '#b07b5c',
        },
        bottom: ochre,
      },
    },
    plum_rock: { texture: { color: ['#544e60', '#534956', '#474357'], noise: 0.055, scale: 7 } },
    reef_rock: { texture: finishCoat('#b97f60') },
    reef_rim: { texture: finishCoat('#d89965') },
    salt_stone: { texture: finishCoat('#edc282') },
    path_tile: {
      texture: {
        paint(x, y) {
          return x === 0 || y === 0 ? '#dfb880' : x === 1 || y === 1 ? '#ffdfab' : '#f4d59d';
        },
      },
    },
    path_star: { texture: star },
    jetty: { texture: { top: deck, side: timber('#bb7646', '#98512c', '#cb8853'), bottom: cedar } },
    cedar: { texture: cedar },
    caulk: { texture: finishCoat('#563534') },
    pillar: { ...c.pillar, texture: timber('#925431', '#753924', '#b87040') },
    palm_bark: { texture: finishCoat('#b16d43') },
    inkwell: { texture: finishCoat('#17374a') },
    mango: { texture: finishCoat('#ffb95d') },
    limewash: { texture: finishCoat('#fff1d4') },
    seafoam: { texture: finishCoat('#a4dfca') },
    casement: {
      ...c.casement,
      texture: {
        paint(x, y) {
          if (x === 0 || y === 0 || x === 15 || y === 15) return '#412b29';
          return x === 7 || x === 8 || y === 8 ? '#80402a' : y < 6 ? '#ffc161' : '#ffe590';
        },
      },
    },
    brass: { texture: finishCoat('#f4af45') },
    deep_gem: { texture: finishCoat('#145475') },
    red_canvas: { texture: finishCoat('#f35031') },
    blue_canvas: { texture: finishCoat('#088597') },
    sailcloth: { texture: finishCoat('#fff3d4') },
    hibiscus: { texture: finishCoat('#e94f34') },
    bell: {
      ...c.bell,
      texture: {
        paint(x, y) {
          if (y <= 2 || y >= 12) return y === 2 || y === 12 ? '#e39d3a' : '#184055';
          return x === 4 || x === 11 ? '#87422c' : '#ffcf59';
        },
      },
      glow: 0.19,
    },
  };
}
