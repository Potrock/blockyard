import { defineShared } from '@platform';
import { artDirection } from '@platform/art';
import { blocks } from './blocks';
import { course } from './course';
import meta from './meta';
import hud from './hud.css?raw';
import { regatta } from './scenery';

export const art = artDirection('Harbor', { accent: meta.accent!, base: '#e1a65e' });

/** The course in the sky (every screen builds its blocks too) and the player. */
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void',
    structures: [...course.blueprints, ...regatta()],
    showcase: {
      eye: { x: -11.5, y: 86.7, z: 8.25 },
      target: { x: 4.75, y: 82.4, z: -0.2 },
      drift: 0.65,
      portrait: { eye: { x: -13, y: 89, z: 22 }, target: { x: 26, y: 76, z: 9 } },
    },
    spawn: course.stages[0].spawn,
    spawnYaw: course.stages[0].yaw,
    time: 0.59,
    freezeTime: true,
    viewDistance: 7,
    lighting: { ...art.lighting, skylight: '#cedeef', haze: 1.25, cloudCover: 0.16, aboveClouds: true, visibility: 82 },
  },
  hud: { hotbar: false, theme: art.theme({ css: hud }) },
  blocks,
  player: { health: false, fallDamage: false, hotbar: 'items' },
});
