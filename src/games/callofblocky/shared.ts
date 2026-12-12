import { defineShared } from '@platform';
import { BLOCKS } from './blocks';
import hudCss from './hud.css?raw';
import { MAPS, WORLD } from './map';
import meta from './meta';
import { peek } from './peek';
import { chopperVehicle, missileVehicle } from './streaks/flight';

export const COLORS = { gold: '#ffb32d', red: '#ff5367', ink: '#061426', cream: '#fff9ee', pink: '#ff709d', teal: '#55e4ce' };

/**
 * The maps (every screen builds them all, far apart in one world, and shoots into them: map.ts),
 * how fighters move (each screen predicts its own: sprint, slide, mantle), and the in-match HUD.
 */
export const shared = defineShared({
  ...meta,
  // Big Kahuna Burger's thatch, bamboo, tiki heads, chain-link and menu board (blocks.ts).
  blocks: BLOCKS,
  // The killstreaks you steer (`streaks/flight.ts`): each pilot's screen flies theirs ahead of the server.
  vehicles: { hellstorm: missileVehicle, chopper: chopperVehicle },
  world: {
    ...WORLD,
    // The home page looks down Jackrabbit Lane from the west end, toward the diner (fighters
    // spawn at their map's spawns; a match on another map moves this there: `world.spawn`).
    spawn: { x: MAPS[0].home.x, y: MAPS[0].home.y, z: MAPS[0].home.z },
    spawnYaw: MAPS[0].home.yaw,
    showcase: { eye: { x: -18, y: 76, z: 8 }, target: { x: 12, y: 68, z: -6 } },
    // Walls, roofs, cars, the diner: shot into, pixel by pixel (each gun's `carve`). The ground
    // layer and everything below it (the storm drain, the drained pool) stay whole, so nobody
    // shoots their way out of a map. A restart puts it all back.
    destructible: { above: WORLD.ground.y },
  },
  player: {
    health: 100,
    regen: { delay: 4.5, perSecond: 35 },
    hurtCooldown: 0,
    pvp: true,
    fallDamage: false,
    hotbar: 'items',
    movement: {
      walk: 6,
      sprint: 8.4,
      crouch: 2.8,
      jump: 1.3,
      gravity: 30,
      acceleration: 16,
      airControl: 4,
      sprintKeys: ['ShiftLeft', 'ShiftRight'],
      crouchKeys: ['KeyC'],
      doubleTapSprint: false,
      edgeGuard: false,
      slide: { speed: 11.5, time: 0.8, friction: 1.3, cooldown: 0.6 },
      mantle: 1.1,
      // Q and E lean out to peek round corners (peek.ts).
      abilities: { peek },
    },
  },
  hud: {
    health: 'bar',
    healthBars: true,
    nameTags: 'sight',
    theme: {
      display: "'Anton', Impact, 'Arial Narrow', sans-serif",
      text: "'Inter', system-ui, sans-serif",
      colors: { accent: COLORS.gold, ink: COLORS.ink, paper: '#08192deb', text: COLORS.cream, danger: COLORS.red, good: COLORS.teal },
      css: hudCss,
    },
  },
});
