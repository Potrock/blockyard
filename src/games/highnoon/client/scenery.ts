import { Blueprint } from '@platform';
import type { Client, Scenery } from '@platform/client';

const blank = (x: number, y: number, z: number) => new Blueprint({ x: 0, y: 0, z: 0 }, { x, y, z });

// A dipped clothesline with alternating swallowtails, points and glass lights.
function pennants() {
  const b = blank(3, 24, 136);
  const cloth = ['red_wool', 'end_stone', 'green_wool', 'yellow_wool'];
  for (let z = 0; z < 136; z++) {
    const t = z / 135;
    const y = Math.round(22 - 32 * t * (1 - t) - 8 * t);
    b.set(1, y, z, 'spruce_log');
    const i = Math.floor(z / 11);
    const d = Math.abs((z % 11) - 5);
    if (d === 5 && i % 2 === 0) {
      b.set(1, y - 1, z, 'spruce_log').set(1, y - 2, z, 'glowstone');
    }
    if (d > 3 || z > 130) continue;
    const length = i % 3 === 0 ? 4 + d : 8 - d * 2;
    for (let k = 1; k <= length; k++) b.set(k >= 6 ? (i % 2) * 2 : 1, y - k, z, k === 2 ? 'end_stone' : cloth[i % cloth.length]);
  }
  return b;
}

// A bracket and a dark iron cage around the golden light.
function lamp() {
  const b = blank(6, 13, 6);
  for (let y = 10; y <= 12; y++) b.set(2, y, 2, 'spruce_log');
  for (const y of [1, 8]) b.fill({ x: 0, y, z: 0 }, { x: 5, y, z: 5 }, 'spruce_log');
  for (const y of [0, 9]) b.fill({ x: 1, y, z: 1 }, { x: 4, y, z: 4 }, 'adobe_trim');
  b.fill({ x: 1, y: 2, z: 1 }, { x: 4, y: 7, z: 4 }, 'glowstone');
  for (const x of [0, 5]) for (const z of [0, 5]) for (let y = 2; y < 8; y++) b.set(x, y, z, 'spruce_log');
  return b;
}

function pear() {
  const b = blank(12, 17, 10);
  // An earthenware pot with a glazed lip and a few flowering pads.
  for (let y = 0; y < 6; y++) {
    const r = y === 5 ? 4.9 : y < 2 ? 3.2 : 4;
    for (let x = 0; x < 12; x++)
      for (let z = 0; z < 10; z++)
        if (Math.hypot(x - 5.5, z - 4.5) < r) b.set(x, y, z, y === 5 ? 'adobe_trim' : y === 2 ? 'end_stone' : 'adobe');
  }
  for (const [x, y, z, s] of [
    [5, 8, 4, 0],
    [3, 10, 4, -1],
    [8, 9, 6, 1],
    [6, 13, 4, 0],
  ]) {
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) if (Math.abs(j) + Math.abs(i) <= 3) b.set(x + i + Math.round(s * j * 0.45), y + j, z, 'green_wool');
    b.set(x + s, y + 3, z, 'red_wool').set(x + s, y + 2, z + 1, 'yellow_wool');
  }
  return b;
}

export const scenery: Scenery[] = [
  { blueprint: pennants(), scale: 1 / 8, placements: [58, 72, 83].map((x) => ({ x: x + 0.25, y: 75.15, z: 40 })) },
  { blueprint: lamp(), scale: 1 / 10, placements: [70, 75, 79, 84].map((x) => ({ x, y: 74.7, z: 41.95 })) },
  {
    blueprint: pear(),
    scale: 1 / 10,
    distance: 38,
    placements: [
      { x: 52.2, y: 72.5, z: 40.1 },
      { x: 60.5, y: 72.5, z: 40.1 },
      { x: 67.3, y: 72.5, z: 40.25 },
      { x: 55, y: 72.5, z: 55.85 },
      { x: 64, y: 72.5, z: 55.9 },
      { x: 84, y: 72.5, z: 55.8 },
    ],
  },
];

/** Low windblown grit, limited to the open street. */
export function wind(client: Client, dt: number) {
  if (Math.floor(client.time * 7) === Math.floor((client.time - dt) * 7)) return;
  const { x, z } = client.camera.position;
  if (Math.abs(z - 48) > 12) return;
  const at = { x: Math.max(49, Math.min(110, x + Math.sin(client.time * 19) * 13)), y: 72.15, z: 48 + 4.5 * Math.sin(client.time * 4.22) };
  client.fx.particles(at, [0.87, 0.54, 0.24], {
    count: 2,
    size: 0.035,
    speed: 0.18,
    gravity: 0.14,
    up: 0.18,
    velocity: { x: 1.8, y: 0.1, z: 0.4 },
    life: 1.6,
    spread: 0.4,
    drag: 0.3,
    collide: false,
  });
}
