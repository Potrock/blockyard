import { defineShared } from '@platform';
import { garden } from './garden';
import meta from './meta';
import hud from './hud.css?raw';

export const shared = defineShared({
  ...meta,
  world: {
    structures: garden(),
    terraform: [{ x: 0, z: 0, radius: 18, blend: 16, height: 69.5 }],
    spawn: { x: 0.5, y: 70, z: 12.5 },
    showcase: {
      eye: { x: 1.5, y: 74, z: 10 },
      target: { x: -5.5, y: 75, z: -4 },
      drift: 1,
      portrait: { eye: { x: 1, y: 74, z: 18 }, target: { x: 0.5, y: 70, z: -4 } },
    },
    time: 0.54,
  },
  hud: { hotbar: false, health: 'bar', theme: { display: "'Barlow Condensed', system-ui, sans-serif", colors: { accent: meta.accent }, css: hud } },
  blocks: {
    meadow: { texture: { color: ['#7cbc51', '#97c957', '#89be55'], scale: 6, noise: 0.07 } },
    hedge: { texture: { color: ['#328659', '#50a456', '#89bf59'], scale: 3 } },
    rose: { texture: { color: '#ff6687', noise: 0.04 }, glow: 0.19 },
    ruby: { texture: { color: '#e53056', noise: 0.03 }, glow: 0.09 },
    garnet: { texture: { color: '#96264d', noise: 0.04 } },
    pearl: { texture: { color: '#fff3c6' }, glow: 0.65, light: 11 },
    garden_path: {
      texture: {
        paint: (x, y) => {
          if (x === 0 || y === 0) return '#ce9683';
          if (x === 1 || y === 1) return '#ffebc9';
          if (x === 15 || y === 15) return '#dfa68a';
          return '#f9c7a2';
        },
      },
    },
    petal_path: {
      texture: {
        paint: (x, y) => {
          const u = Math.abs(2 * x - 15),
            v = Math.abs(2 * y - 15);
          if (Math.max(u, v) === 15) return '#ce9683';
          if (u + v < 6) return '#ffe69a';
          if (Math.min(u, v) < 5 && u + v < 12) return '#f59090';
          return '#fed4ad';
        },
      },
    },
  },
  player: { health: 20, hotbar: 'items' },
});
