import { defineShared } from '@platform';
import meta from './meta';
import { MAPS, STRUCTURES } from './world';

/** Where people come in: the first map's lobby (the game moves them to the one in use). */
const LOBBY = MAPS[0].lobby;
const centre = MAPS[0].center;

/**
 * The block items: the block each places (the server's building rules) and shows as (each
 * screen's look: in the hotbar, in hand, dropped). Each team has its wool.
 */
export const BLOCK_ITEMS: Record<string, string> = {
  wool_red: 'red_wool',
  wool_blue: 'blue_wool',
  wool_green: 'green_wool',
  wool_yellow: 'yellow_wool',
  planks: 'oak_planks',
  end_stone: 'end_stone',
  obsidian: 'obsidian',
};

/** The islands in the void. Players keep their own clothes under the lobby gloves until they take a team. */
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void',
    // Every map and its lobby, far apart (every screen builds their blocks too).
    structures: STRUCTURES,
    spawn: LOBBY.spawn,
    spawnYaw: LOBBY.yaw,
    showcase: {
      eye: { x: centre.x + 16, y: centre.y + 15, z: centre.z + 29 },
      target: { x: centre.x - 10, y: centre.y + 3, z: centre.z + 6 },
      drift: 3,
      portrait: {
        eye: { x: centre.x + 24, y: centre.y + 23, z: centre.z + 42 },
        target: { x: centre.x, y: centre.y - 7, z: centre.z },
      },
    },
    time: 0.36,
    freezeTime: true,
    viewDistance: 8,
  },
  player: {
    hotbar: 'items',
    health: 20,
    regen: { delay: 5, perSecond: 0.5 },
    fallDamage: true,
    // Players fight each other (swords, bows, fireballs).
    pvp: true,
  },
});
