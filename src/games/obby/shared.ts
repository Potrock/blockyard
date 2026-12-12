import { defineShared } from '@platform';
import { course } from './course';
import meta from './meta';
import hud from './hud.css?raw';
import { regatta } from './scenery';

/** The course in the sky (every screen builds its blocks too) and the player. */
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void',
    structures: [...course.blueprints, ...regatta()],
    showcase: {
      eye: { x: -11, y: 87, z: 10 },
      target: { x: 8, y: 83, z: -2 },
      portrait: { eye: { x: -13, y: 89, z: 22 }, target: { x: 26, y: 76, z: 9 } },
    },
    spawn: course.stages[0].spawn,
    spawnYaw: course.stages[0].yaw,
    time: 0.59,
    freezeTime: true,
    viewDistance: 10,
  },
  hud: { hotbar: false, theme: { display: "'Barlow Condensed', system-ui, sans-serif", colors: { accent: meta.accent }, css: hud } },
  blocks: {
    // Warm decking above an enamel band. The brass studs stay readable from the previous jump.
    flight_deck: {
      texture: {
        top: 'birch_planks',
        bottom: 'cyan_concrete',
        side: {
          paint: (x, y) => {
            if (y < 3) return y === 0 ? '#fff0bf' : '#e89c44';
            if (y < 5 || y > 13) return '#183a59';
            if ((x === 2 || x === 13) && (y === 8 || y === 9)) return '#ffd06c';
            if (Math.abs(2 * x - 15) + Math.abs(2 * y - 17) <= 5) return '#f7fcdd';
            return y === 5 ? '#279ab1' : '#17728a';
          },
        },
      },
    },
  },
  player: { health: false, fallDamage: false, hotbar: 'items' },
});
