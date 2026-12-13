import { defineShared } from '@platform';
import { artDirection } from '@platform/art';
import { garden } from './garden';
import meta from './meta';
import hud from './hud.css?raw';

export const art = artDirection('Garden', { accent: meta.accent!, base: '#f6bc9c', trim: '#da355f' });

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
    lighting: art.lighting,
  },
  hud: { hotbar: false, health: 'bar', theme: art.theme({ css: hud }) },
  blocks: {
    meadow: { texture: { color: ['#7cbc51', '#97c957', '#89be55'], scale: 6, noise: 0.07 } },
    hedge: { texture: art.tile('leaves', 'foliage') },
    rose: { texture: art.tile('gem', '#ff688b'), glow: 0.19 },
    ruby: { texture: art.tile('gem', 'trim'), glow: 0.09 },
    garnet: { texture: art.tile('gem', '#a12549') },
    pearl: { texture: art.tile('gem', 'light'), glow: 0.65, light: 11 },
    garden_path: { texture: art.tile('paver', 'base') },
    petal_path: { texture: art.tile('paver', 'base', 'flower') },
    canopy_shade: { texture: art.tile('leaves', '#bd527a') },
    canopy_bloom: { texture: art.tile('leaves', '#f798ab') },
    canopy_tip: { texture: art.tile('leaves', '#ffe0d6') },
    canopy_mint: { texture: art.tile('leaves', '#247867') },
    canopy_spring: { texture: art.tile('leaves', '#87bf57') },
    garden_lamp: { like: 'glowstone', texture: art.tile('lamp', 'metal'), glow: 0.72 },
    garden_post: { texture: art.tile('enamel', '#8c4052', 'heart') },
    garden_band: { texture: art.tile('enamel', '#15736a', 'flower') },
    garden_rim: { texture: art.tile('paver', 'light') },
    garden_dais: { texture: { side: art.tile('enamel', 'trim', 'heart'), all: art.tile('paver', 'metal') } },
    garden_rail: { texture: art.tile('timber', '#c88e55') },
  },
  player: { health: 20, hotbar: 'items' },
});
