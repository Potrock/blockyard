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
      eye: { x: -15, y: 90, z: 22 },
      target: { x: 8, y: 87, z: -8 },
      drift: 2.5,
      portrait: { eye: { x: -12, y: 93, z: 42 }, target: { x: 14, y: 76, z: -1 } },
    },
    time: 0.37,
    viewDistance: 12,
  },
  hud: { hotbar: false, theme: { display: "'Barlow Condensed', system-ui, sans-serif", colors: { accent: meta.accent }, css: hud } },
  player: { health: false, hotbar: 'items' },
});
