import { defineShared } from '@platform';
import { BLOCKS } from '../blocks';
import { MAPS, WORLD } from '../map';
import meta from './map.meta';

/**
 * Dev preview: the maps on their own, to fly round (double-tap Space, or F), in their world and
 * at their time of day. It starts on Jackrabbit Lane; `/tp 512 70 30` goes to Big Kahuna Burger,
 * `/tp -470 75 30` to Hijacked's yacht, `/tp 0 75 540` to Nukeblock, `/tp 0 75 -484` to Rust,
 * and `/tp 512 74 520` to Neon Pier.
 */
export const shared = defineShared({
  ...meta,
  blocks: BLOCKS,
  world: {
    ...WORLD,
    spawn: MAPS[0].spawns[0],
    spawnYaw: MAPS[0].spawns[0].yaw,
  },
  player: { health: false, fly: true, hotbar: 'items' },
});
