import { defineShared } from '@platform';
import { artDirection } from '@platform/art';
import { BLOCKS } from './blocks';
import { cartVehicle } from './cart';
import { course } from './course';
import footingTiles from './course/footing.baked';
import meta from './meta';
import { BASE, GROUND_DEPTH } from './scale';

const first = course.holes[0];

/**
 * Keep the 4,000 tiles out of the catalog process. Decode only inside a room or its screen.
 */
let footing: ReturnType<typeof footingTiles> | undefined;

/**
 * The course (every screen builds its blocks, and the ball and the cart run on its ground), the
 * blocks it's made of, the golfer, and the cart they drive.
 */
export const shared = defineShared({
  ...meta,
  world: {
    terrain: 'void',
    // The mesh supplies the visible surface and pond beds. A visible
    // subsurface added one buried draw per column across the entire course.
    ground: { y: BASE - 1, top: 'rough', fill: 'turf', depth: GROUND_DEPTH },
    get structures() {
      return (footing ??= footingTiles());
    },
    spawn: { x: first.cartTee.x, y: first.tee.y + 1, z: first.cartTee.z + 2 },
    spawnYaw: first.tee.yaw,
    showcase: {
      eye: { x: first.tee.x + 21, y: first.tee.y + 15, z: first.tee.z - 16 },
      target: { x: first.tee.x - 13, y: first.tee.y, z: first.tee.z - 54 },
      drift: 3,
      portrait: {
        eye: { x: first.tee.x + 19, y: first.tee.y + 25, z: first.tee.z - 16 },
        target: { x: first.tee.x + 4, y: first.tee.y - 4, z: first.tee.z - 49 },
      },
    },
    time: 0.368,
    lighting: { ...artDirection('Orchard').lighting, backdrop: 'alpine', haze: 0.72, water: '#12768f', shallows: '#31bebb' },
    freezeTime: true,
    viewDistance: 12,
  },
  blocks: BLOCKS,
  player: {
    health: false,
    fallDamage: false,
    hotbar: 'items',
    movement: { walk: 4.6, sprint: 7.2, jump: 1.25 },
  },
  vehicles: { cart: cartVehicle },
  hud: {
    health: 'none',
    nameTags: 'always',
    theme: {
      display: "'Barlow Condensed', 'Arial Narrow', sans-serif",
      text: "'Barlow', system-ui, sans-serif",
      fonts: ['Barlow Condensed:500;600;700', 'Barlow:400;600'],
      colors: { accent: '#9be26b', ink: '#0d1a10', paper: '#10231599', text: '#f3f7ef', danger: '#ff6b5a', good: '#9be26b' },
    },
  },
});
