import { defineShared } from '@platform';
import meta from './meta';
import hud from './hud.css?raw';
import { islands, PIER_SPAWN } from './world';

const structures = islands();

/** The sky islands (every screen builds their blocks too) and the player. The airship is the server's (a prop). */
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void',
    structures,
    spawn: PIER_SPAWN,
    spawnYaw: -Math.PI / 2,
    showcase: {
      eye: { x: 39, y: 87, z: -21 },
      target: { x: 10, y: 88, z: 6 },
      drift: 2,
      portrait: { eye: { x: 39, y: 91, z: -39 }, target: { x: 14, y: 84, z: -1 } },
    },
    time: 0.37,
    viewDistance: 12,
  },
  hud: { hotbar: false, theme: { display: "'Barlow Condensed', system-ui, sans-serif", colors: { accent: meta.accent }, css: hud } },
  player: { health: false, hotbar: 'items' },
});
