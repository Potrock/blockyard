import { Blueprint } from '@platform';
import type { Scenery } from '@platform/client';
import { midway } from './midway';

// Jackrabbit Lane's two houses get different striped canvas and window boxes.
function awning(color: string) {
  const b = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 36, y: 9, z: 10 });
  for (let x = 0; x < 36; x++) {
    const fabric = Math.floor(x / 4) % 2 ? 'white_concrete' : color;
    for (let z = 0; z < 10; z++) b.set(x, 8 - Math.floor(z / 2), z, fabric);
    for (let y = x % 4 === 0 || x % 4 === 3 ? 2 : 1; y <= 4; y++) b.set(x, y, 9, fabric);
    if (x === 1 || x === 34) for (let z = 0; z <= 8; z++) b.set(x, 2 + Math.floor(z / 5), z, 'white_concrete');
  }
  return b;
}

function flowers() {
  const b = new Blueprint({ x: 0, y: 0, z: 0 }, { x: 24, y: 10, z: 5 });
  b.fill({ x: 0, y: 0, z: 0 }, { x: 23, y: 3, z: 4 }, 'oak_planks');
  b.fill({ x: 0, y: 3, z: 0 }, { x: 23, y: 3, z: 4 }, 'white_concrete');
  for (let x = 0; x < 24; x++)
    for (let z = 1; z < 4; z++) {
      for (let y = 4; y <= 4 + ((x + z * 3) % 3); y++) b.set(x, y, z, 'green_wool');
    }
  for (let x = 1; x < 23; x += 4) {
    const y = x % 3 === 0 ? 8 : 7;
    const petals = x % 3 === 0 ? 'yellow_wool' : 'red_wool';
    for (const [i, j] of [
      [-1, 0],
      [1, 0],
      [0, 1],
      [0, -1],
    ])
      b.set(x + i, y + j, 3, petals);
    b.set(x, y, 3, 'white_concrete');
  }
  return b;
}

function canopy(s: number, color: string): Scenery {
  return {
    blueprint: awning(color),
    scale: 1 / 8,
    pivot: { x: 18, y: 0, z: 0 },
    placements: [-23, -13].map((x) => ({ x, y: 67, z: s === 1 ? -12 : 13, yaw: s === 1 ? 0 : Math.PI })),
  };
}

export const scenery: Scenery[] = [
  ...midway,
  canopy(1, 'red_wool'),
  canopy(-1, 'blue_wool'),
  {
    blueprint: flowers(),
    scale: 1 / 8,
    pivot: { x: 12, y: 0, z: 0 },
    distance: 42,
    placements: [-23, -13].flatMap((x) => [
      { x, y: 64.46, z: -12 },
      { x, y: 64.46, z: 13, yaw: Math.PI },
      { x: x === -23 ? -22.5 : -15, y: 69.4, z: -12 },
      { x: x === -23 ? -22.5 : -15, y: 69.4, z: 13, yaw: Math.PI },
    ]),
  },
];
