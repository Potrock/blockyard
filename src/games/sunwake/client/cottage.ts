import { Micro, MicroModel } from '@platform/art';
import type { Facade } from '../shared';
import {
  bronze,
  brass,
  cedar,
  compass,
  cream,
  face,
  gardenNoise,
  gold,
  honey,
  iron,
  lamp,
  mahogany,
  navy,
  oak,
  sea,
  steel,
  teal,
  timber,
  vermilion,
  white,
  wood,
  type Front,
} from './craft';

const tile = {
  sun_tile: [0x9e341d, 0xd83b1c, 0xee5023, 0xf46127, 0xff7b30],
  dusk_tile: [0x652038, 0x982c43, 0xb4374a, 0xc74047, 0xe05851],
  tide_tile: [0x123550, 0x0e5067, 0x12687a, 0x16798a, 0x229391],
};

/** Recess the light behind a frame, then stand the louvres proud of it. */
function windowBay(f: Front, x: number, y: number, z: number, shutter: number, fine: boolean) {
  f(x, y - 0.09, z, 1.22, 2.17, 0.17, mahogany);
  f(x, y + 0.04, z + 0.09, 0.98, 1.92, 0.12, 0xffbf55, 0.155);
  f(x, y + 0.48, z + 0.11, 0.88, 1.49, 0.124, 0xffe69d, 0.19);
  f(x, y + 0.06, z + 0.17, 0.089, 1.88, 0.09, timber);
  for (const t of [0.66, 1.31]) f(x, y + t, z + 0.19, 1.03, 0.089, 0.1, timber);
  f(x, y - 0.16, z + 0.09, 1.41, 0.2, 0.53, wood);
  f(x, y + 2.02, z + 0.04, 1.42, 0.16, 0.37, timber);
  if (!fine) return;
  f(x, y + 2.18, z + 0.055, 1.47, 0.075, 0.43, oak);
  for (const s of [-1, 1]) {
    f(x + s * 0.532, y - 0.04, z + 0.11, 0.105, 2.08, 0.18, cedar);
    f(x + s * 0.42, y + 0.12, z + 0.175, 0.047, 1.79, 0.041, honey);
    if (!shutter) continue;
    const a = x + s * 0.874;
    f(a, y - 0.02, z + 0.04, 0.48, 2.05, 0.24, shutter);
    for (let i = 1; i < 10; i++) f(a, y + 0.178 * i, z + 0.178, 0.39, 0.115, 0.1, i === 9 ? teal : sea);
    for (const h of [0.04, 1.82]) {
      f(a, y + h, z + 0.176, 0.59, 0.147, 0.15, navy);
      f(a + s * 0.17, y + h + 0.03, z + 0.264, 0.104, 0.09, 0.06, gold);
    }
  }
}

/** Overlapping curved canvas and a stitched scalloped hem. */
export function awning(m: MicroModel, y: number, z: number, length: number, c: number) {
  for (let i = -2; i <= 2; i++) {
    const color = i % 2 ? cream : c;
    for (let j = 0; j < 7; j++) {
      const u = j / 6;
      m.box(i, y + 0.75 - 0.68 * u * u, z + length * u, 1, 0.23, length / 6 + 0.12, color);
    }
    m.box(i, y - 0.12, z + length, 1, 0.38, 0.21, color);
    m.box(i, y - 0.23, z + length, 0.82, 0.2, 0.208, color);
    m.box(i, y - 0.26, z + length, 0.53, 0.12, 0.21, color);
    m.box(i, y - 0.12, z + length + 0.11, 0.81, 0.077, 0.075, i % 2 ? 0xeac684 : honey);
  }
}

function flowerBox(m: MicroModel, g: Micro.Garden, x: number, y: number, z: number, flame: boolean) {
  m.box(x, y - 0.42, z, 1.64, 0.42, 0.58, wood);
  m.box(x, y - 0.13, z, 1.76, 0.12, 0.66, timber);
  m.box(x, y - 0.42, z + 0.28, 1.7, 0.076, 0.11, brass);
  m.box(x, y - 0.03, z, 1.53, 0.09, 0.456, 0x315731);
  for (const s of [-1, 1]) {
    m.box(x + s * 0.59, y - 0.58, z - 0.12, 0.13, 0.51, 0.34, cedar);
    m.box(x + s * 0.66, y - 0.36, z + 0.31, 0.12, 0.32, 0.084, navy);
  }
  for (let j = -3; j <= 3; j++) {
    const a = x + 0.208 * j,
      b = z + 0.096 * Math.cos(j * 4),
      h = y + g.noise.integer(2, 6) / 16;
    m.box(a, y, b, 0.34, h - y, 0.36, j % 2 ? 0x3d8937 : 0x2e7340);
    m.box(a, h - 0.12, b + 0.12, 0.25, 0.19, 0.24, j % 2 ? 0x84ba36 : 0x64a836);
    if (j % 2) {
      const c = flame ? 0xff502b : 0xf45865;
      m.box(a, h, b, 0.13, 0.23, 0.14, 0x4a8735);
      m.box(a, h + 0.15, b, 0.37, 0.12, 0.12, c);
      m.box(a, h + 0.12, b, 0.16, 0.225, 0.26, c);
      m.box(a, h + 0.162, b + 0.12, 0.09, 0.1, 0.09, honey);
    }
  }
  g.vine(x - 0.48, y + 0.07, z + 0.35, 0, 7);
  g.vine(x + 0.37, y + 0.02, z + 0.33, 0, 4);
}

export function cottage(options: Facade, fine = true) {
  const { roof = 'sun_tile', wall = 'limewash', loft, shop } = options;
  const m = new MicroModel(fine ? 16 : 6);
  const col = tile[roof],
    canvas = roof === 'tide_tile' ? sea : vermilion;
  const stucco = wall === 'mango' ? 0xffbb62 : wall === 'seafoam' ? 0xa4dfca : cream;
  const eave = loft ? 7 : 3;
  const seed = (shop ? 62 : 13) + (loft ? 1 : 3) + col[0];
  const { integer: ri } = gardenNoise(seed);
  const garden = new Micro.Garden(m, seed + 44);
  const front = face(m, 0, 0, 0);
  for (let side = 0; side < 4; side++) {
    const f = face(m, side, 0, -3);
    // Baseboard, floor joists and iron-shod posts follow the walkable rooms.
    for (let y = 0; y < eave; y += 4) {
      for (const s of [-1, 1]) {
        f(s * 3.24, y, 3.49, 0.53, 4, 0.16, timber);
        f(s * 3.25, y + 0.24, 3.596, 0.235, 3.2, 0.11, wood);
        f(s * 3.24, y, 3.49, 0.63, 0.296, 0.31, mahogany);
        f(s * 3.24, y + 2.73, 3.55, 0.63, 0.174, 0.28, cedar);
        if (fine) {
          f(s * 3.25, y + 0.27, 3.57, 0.52, 0.132, 0.26, brass);
          f(s * 3.25, y + 2.712, 3.695, 0.133, 0.13, 0.111, gold);
        }
        if (side === 0 && shop && y === 0) continue;
        windowBay(f, s * (side % 2 ? 1 : 2), y + 1, 3.5, side % 2 ? 0 : teal, fine);
      }
      f(0, y + 3, 3.53, 7.18, 0.24, 0.26, mahogany);
      f(0, y + 3.21, 3.58, 7.33, 0.15, 0.29, wood);
      if (side !== 0 || y > 0) {
        f(0, y + 0.21, 3.5, 7, 0.14, 0.22, cedar);
        f(0, y + 0.79, 3.51, 7, 0.17, 0.26, timber);
        if (fine) for (let j = -3; j <= 3; j++) f(j, y + 3.4, 3.574, 0.189, 0.24, 0.23, oak);
      }
    }
    if (side % 2 === 0) {
      for (const s of [-1, 1]) {
        const x = s * 0.73;
        f(x, 0.001, 3.52, 0.405, 3.05, 0.29, shop && side === 0 ? teal : cedar);
        f(x, 0.001, 3.53, 0.48, 0.25, 0.47, steel);
        f(x, 2.78, 3.56, 0.53, 0.18, 0.53, brass);
        if (fine) f(x, 0.41, 3.69, 0.19, 2.17, 0.11, wood);
      }
      f(0, 3, 3.55, 2.155, 0.18, 0.35, cedar);
    }
  }
  if (shop) {
    for (const s of [-1, 1]) {
      m.box(s * 1.635, 0.86, 0.65, 2.15, 0.186, 0.76, wood);
      m.box(s * 1.635, 0.88, 0.99, 2.16, 0.085, 0.127, gold);
      m.box(2 * s, 0, 2, 0.24, 3.63, 0.24, cedar);
      m.box(2 * s, 0.06, 2, 0.34, 0.46, 0.34, steel);
      m.box(2 * s, 2.78, 2, 0.32, 0.18, 0.32, brass);
      lamp(m, s * 1.61, 1.04, 0.85, 0.77);
    }
  }
  awning(m, 3.37, 0.52, shop ? 2.1 : 1.1, canvas);
  if (fine) {
    for (const s of [-1, 1]) {
      for (let y = 0; y < eave; y += 4) if (!shop || y > 0) flowerBox(m, garden, 2 * s, 1 + y, 0.947, roof !== 'sun_tile');
      if (!shop) {
        front(1.09 * s, 2, 0.71, 0.46, 0.12, 0.58, navy);
        lamp(m, 1.09 * s, 2.13, 0.88, 0.65);
      }
      m.box(s * 3.4, eave - 0.26, 0.67, 0.326, 0.39, 0.42, mahogany);
      if (roof !== 'tide_tile') garden.vine(3.45 * s, eave + 0.09, 0.83, 0, ri(13, 25));
    }
    if (loft) {
      for (const s of [-1, 1]) m.line(s * 0.17, 4.09, 0.59, s * 1.35, 5.61, 0.59, 0.21, timber);
      m.box(0, 4, 0.542, 0.21, 3.22, 0.21, cedar);
    }
  }
  // Solid gable, exposed rafters front and back, inset round window.
  for (let j = 0; j < 9; j++) {
    const w = 7.26 - j * 0.806;
    m.box(0, eave + 0.75 + j * 0.432, -3, w, 0.51, 7.06, stucco);
  }
  for (const side of [0, 2]) {
    const f = face(m, side, 0, -3);
    f(0, eave + 1, 3.57, 7.1, 0.25, 0.26, timber);
    f(0, eave + 1.18, 3.61, 0.235, 3.36, 0.25, wood);
    if (fine)
      for (const s of [-1, 1]) {
        for (let j = 0; j < 7; j++) f(s * (2.58 - j * 0.255), eave + 1.24 + j * 0.185, 3.605, 0.46, 0.285, 0.195, wood);
        f(s * 2.67, eave + 0.86, 3.85, 0.36, 0.31, 0.68, cedar);
      }
    const cy = eave + 2.38;
    for (const [r, v, c] of [
      [0.95, 3.679, mahogany],
      [0.806, 3.756, brass],
      [0.69, 3.851, navy],
      [0.56, 3.956, 0xffdb7c],
    ]) {
      const glow = c === 0xffdb7c ? 0.26 : 0;
      f(0, cy - r * 0.49, v, 2 * r, 0.98 * r, 0.186, c, glow);
      f(0, cy - r, v, 0.98 * r, 2 * r, 0.186, c, glow);
      f(0, cy - r * 0.786, v, 1.572 * r, 1.572 * r, 0.186, c, glow);
    }
    f(0, cy - 0.56, 4.05, 0.105, 1.11, 0.14, cedar);
    f(0, cy - 0.05, 4.05, 1.14, 0.122, 0.14, cedar);
    f(0, eave + 3.74, 4.03, 0.23, 1.34, 1.05, cedar);
    f(0, eave + 3.74, 4.32, 0.91, 0.92, 0.21, navy);
    compass(f, 0, eave + 4.21, 4.474, 0.97);
  }
  // Eighteen small steps of clay tiles per face. The full eave casts a shadow
  // across the wall and the ridge is finished with brass-capped barge boards.
  for (const s of [-1, 1]) {
    m.box(s * 4.56, eave + 0.15, -3, 0.24, 0.565, 9.65, col[0]);
    m.box(s * 4.64, eave + 0.44, -3, 0.17, 0.135, 9.79, gold);
    if (fine)
      for (let i = -4; i <= 4; i++) {
        m.box(s * 3.97, eave + 0.02, -3 + i * 0.985, 1.16, 0.29, 0.24, cedar);
        m.box(s * 4.375, eave + 0.04, -3 + i * 0.985, 0.33, 0.31, 0.32, wood);
      }
    const count = fine ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const t = i / count,
        x = (4.57 - 4.54 * t) * s,
        y = eave + 0.48 + t * 4.57;
      const w = 4.62 / count;
      m.box(x, y - 0.26, -3, w + 0.39, w + 0.32, 9.36, mahogany);
      m.box(x, y, -3, w + 0.23, w + 0.33, 9.55, col[1 + (i % 2)]);
      if (!fine)
        for (let k = -4; k <= 4; k++)
          m.box(x + 0.095 * s, y + w + 0.141, k * 1.048 - 3, 0.546, 0.315, 0.847, col[2 + ((k + i + 4) % 2)]);
      if (fine)
        for (let k = 0; k < 11; k++) {
          const z = -7.31 + k * 0.836 + (i % 2) * 0.22;
          m.box(x + 0.035 * s, y + w + 0.16, z, w + 0.23, 0.235, 0.798, col[ri(2, 3)]);
          m.box(x + 0.086 * s, y + w + 0.27, z - 0.32, w + 0.18, 0.176, 0.119, col[ri(3, 4)]);
        }
      for (const z of [1.76, -7.76]) {
        m.box(x, y - 0.174, z, w + 0.24, w + 0.49, 0.345, cedar);
        m.box(x, y + 0.03, z + (z > 0 ? 0.15 : -0.15), w + 0.174, w + 0.25, 0.188, cream);
        if (fine && i % 4 === 0) m.box(x, y + 0.19, z + (z > 0 ? 0.25 : -0.25), 0.155, 0.155, 0.125, brass);
      }
    }
  }
  m.box(0, eave + 4.94, -3, 0.81, 0.45, 9.93, col[0]);
  m.box(0, eave + 5.32, -3, 0.61, 0.18, 9.94, col[3]);
  for (let j = -5; j <= 5; j++) m.box(0, eave + 5.18, j * 0.95 - 3, 0.791, 0.41, 0.128, j % 5 ? col[1] : gold);
  m.box(-2, eave + 2, -5, 0.894, 3.56, 0.9, 0xffe7bd);
  m.box(-2, eave + 4.87, -5, 1, 0.17, 1, bronze);
  m.box(-2, eave + 5.54, -5, 1.187, 0.31, 1.177, mahogany);
  m.box(-2, eave + 5.83, -5, 0.77, 0.074, 0.77, iron);
  if (fine) {
    for (let j = 0; j < 4; ++j) m.box(-1.86 - 0.33 * (j % 2), eave + 3.49 + 0.29 * j, -4.533, 0.352, 0.159, 0.077, 0xca8353);
    for (const u of [-1, 1])
      for (const v of [-1, 1]) m.box(-2 + u * 0.355, eave + 5.74, -5 + v * 0.35, 0.126, 0.615, 0.126, steel);
    m.box(-2, eave + 6.27, -5, 1.124, 0.17, 1.11, teal);
    m.box(-2, eave + 6.44, -5, 0.78, 0.12, 0.78, navy);
    m.box(-2, eave + 6.56, -5, 0.53, 0.072, 0.53, white);
  }
  return m;
}
