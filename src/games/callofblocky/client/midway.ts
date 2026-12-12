import { Blueprint } from '@platform';
import type { Scenery } from '@platform/client';
import { FONT, layout, sprite } from '../maps/kit';
import { pierPoint, RACING_GAMES } from '../maps/pier';

// Static details are batched on the screen. These do not add collisions to the walking grid.
function controller(): Scenery {
  const bp = new Blueprint({ x: 0, y: -14, z: 0 }, { x: 16, y: 22, z: 17 });
  bp.fill({ x: 0, y: 0, z: 0 }, { x: 15, y: 0, z: 15 }, 'blue_concrete');
  bp.fill({ x: 0, y: 1, z: 1 }, { x: 15, y: 1, z: 1 }, 'neon_cyan');
  bp.fill({ x: 3, y: 1, z: 7 }, { x: 4, y: 5, z: 8 }, 'iron_block');
  bp.fill({ x: 2, y: 5, z: 6 }, { x: 5, y: 7, z: 9 }, 'neon_red');
  for (const x of [9, 12]) bp.fill({ x, y: 1, z: 8 }, { x: x + 1, y: 2, z: 9 }, x === 9 ? 'neon_yellow' : 'neon_pink');
  bp.fill({ x: 4, y: -9, z: 16 }, { x: 11, y: -3, z: 16 }, 'blue_concrete');
  for (const x of [6, 9]) bp.fill({ x, y: -7, z: 16 }, { x, y: -5, z: 16 }, 'neon_yellow');
  return {
    blueprint: bp, scale: 1 / 16, pivot: { x: 8, y: 0, z: 8 }, distance: 35,
    placements: RACING_GAMES.flatMap((x) => [x, x + 1].flatMap((u) => [
      pierPoint(u, 16, 1), { ...pierPoint(u, 21, 1), yaw: Math.PI },
    ])),
  };
}

function tickets(): Scenery {
  const bp = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 35, y: 9, z: 2 });
  bp.fill({ x: 0, y: 0, z: 0 }, { x: 34, y: 8, z: 0 }, 'blue_concrete');
  const rows = layout('TICKETS', FONT);
  sprite(bp, rows, { X: 'neon_yellow' }, (x, y) => ({ x: x + 4, y: y + 2, z: 1 }));
  for (let i = 0; i <= 34; i += 2) for (const y of [0, 8]) bp.set(i, y, 1, 'neon_pink');
  return {
    blueprint: bp, scale: .125, pivot: { x: 17.5, y: 4.5, z: 0 },
    placements: [-8, 8].flatMap((x) => [
      pierPoint(x, -20.5, 3.35), { ...pierPoint(x, -25.5, 3.35), yaw: Math.PI },
    ]),
  };
}

/** Rows of bright little duck prizes on the midway. */
function prize(): Scenery {
  const bp = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 12, y: 12, z: 13 });
  bp.fill({ x: 1, y: 0, z: 1 }, { x: 10, y: 4, z: 9 }, 'yellow_concrete');
  for (const x of [0, 10]) bp.fill({ x, y: 2, z: 0 }, { x: x + 1, y: 5, z: 5 }, 'orange_concrete');
  bp.fill({ x: 2, y: 5, z: 2 }, { x: 9, y: 11, z: 9 }, 'yellow_concrete');
  bp.fill({ x: 3, y: 6, z: 10 }, { x: 8, y: 7, z: 12 }, 'orange_concrete');
  for (const x of [3, 8]) bp.set(x, 9, 9, 'black_concrete');
  return {
    blueprint: bp, scale: 1 / 8, pivot: { x: 6, y: 0, z: 6 },
    placements: [-30, 30].flatMap((x) => [-17, 17].flatMap((z) => [-1, 0, 1].map((dx) => ({
      ...pierPoint(x + dx * 1.8, z - Math.sign(z) * 2, 2), yaw: z > 0 ? Math.PI : 0,
    })))),
  };
}

function sailboat(): Scenery {
  const bp = new Blueprint({ x: -16, y: 0, z: -5 }, { x: 33, y: 34, z: 11 });
  for (let i = 0; i < 5; i++) bp.fill({ x: -11 - i, y: i, z: -i }, { x: 11 + i, y: i, z: i }, i === 3 ? 'pink_concrete' : 'white_concrete');
  bp.fill({ x: 0, y: 5, z: 0 }, { x: 0, y: 33, z: 0 }, 'spruce_planks');
  bp.fill({ x: -4, y: 31, z: 0 }, { x: -1, y: 33, z: 0 }, 'neon_pink');
  for (let i = 0; i < 22; i++) {
    const h = 7 + i;
    bp.fill({ x: 1, y: h, z: 0 }, { x: 12 - Math.floor(i / 2), y: h, z: 0 }, i >= 4 && i <= 7 ? 'pink_concrete' : 'white_concrete');
    bp.fill({ x: -11 + Math.floor(i / 2), y: h, z: 0 }, { x: -10 + Math.floor(i / 2), y: h, z: 0 }, 'white_concrete');
  }
  return {
    blueprint: bp, scale: .5, distance: 125,
    placements: [[-52, -61, -.4], [57, -47, .8], [-31, 65, .25], [23, 88, -.3]].map(([x, z, yaw]) => ({
      ...pierPoint(x, z, -1.7), yaw,
    })),
  };
}

export const midway = [controller(), tickets(), prize(), sailboat()];
