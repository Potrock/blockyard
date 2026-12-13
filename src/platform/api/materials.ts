/** Studio swatches and the block palette used by creator packs. */
export const colors: Record<string, number> = {
  yellow_concrete: 0xf5b534,
  black_concrete: 0x232635,
  gray_concrete: 0x495267,
  light_gray_concrete: 0xb2bbcb,
  white_concrete: 0xf5f4ed,
  light_blue_concrete: 0x94dfe5,
  cyan_concrete: 0x286376,
  blue_concrete: 0x2b54a0,
  purple_concrete: 0x6547a9,
  orange_concrete: 0xfa702c,
  red_concrete: 0xd33933,
  green_concrete: 0x349867,
  lime_concrete: 0x8ccc37,
  neon_red: 0xff3d59,
  neon_yellow: 0xffec81,
  neon_cyan: 0x64f6ed,
  green_wool: 0x329e68,
  blue_wool: 0x4577ec,
  red_wool: 0xe9613e,
  stone_bricks: 0x616885,
  oak_leaves: 0x30985a,
  oak_log: 0x704020,
  grass_block: 0x74bb51,
  birch_planks: 0xfbd89a,
  white_wool: 0xe6ece7,
  obsidian: 0x342d60,
  oak_planks: 0xc08a55,
  end_stone: 0xeabb7d,
  glowstone: 0xffda65,
};

export const finishes = {
  Orchard: ['oak_log', 'birch_planks', 'oak_leaves'],
  Coast: ['white_wool', 'birch_planks', 'blue_wool'],
  Ember: ['stone_bricks', 'oak_planks', 'red_wool'],
  Midnight: ['obsidian', 'stone_bricks', 'glowstone'],
  Alpine: ['oak_log', 'stone_bricks', 'white_wool'],
  Garden: ['stone_bricks', 'end_stone', 'green_wool'],
  Harbor: ['obsidian', 'white_wool', 'blue_wool'],
  Festival: ['oak_log', 'white_wool', 'red_wool'],
};
export type Finish = keyof typeof finishes;

/** The three fabric/paint slots follow a scene finish. Structural details retain their materials. */
export function materials(finish: Finish) {
  const [dark, base, trim] = finishes[finish];
  return {
    dark, base, trim, light: 'white_concrete', metal: 'gray_concrete', glow: 'glowstone',
    foliage: 'oak_leaves', sprout: 'lime_concrete', wood: 'oak_planks', glass: 'light_blue_concrete',
    accent: 'yellow_concrete', shadow: 'black_concrete', stone: 'stone_bricks',
  };
}

export type MaterialRole = keyof ReturnType<typeof materials>;
