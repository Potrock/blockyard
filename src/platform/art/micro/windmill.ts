import { MicroModel } from './model';
import { steel, navy, gold, brass, red, cream, wood, oak, timber, stone, gardenNoise } from './palette';

/** The door faces +Z. Place the rotor at (0, axleHeight, 0), with the same yaw and scale. */
export const axleHeight = 3.8125;
export function windmill() {
  const m = new MicroModel();
  const { pick } = gardenNoise(312);
  // Dry masonry, inset windows and timber framing.
  m.box(0, 0, 0, 3.94, 0.44, 3.94, 0xb29271);
  m.box(0, 0.31, 0, 3.56, 2.38, 3.56, 0xf2dbaf);
  m.box(0, 2.5, 0, 3.19, 2.38, 3.19, 0xffebc3);
  for (let i = -3; i <= 3; i++)
    for (let j = 0; j < 3; j++) {
      const x = i * 0.5;
      m.box(x, j * 0.25, 1.81, 0.48, 0.235, 0.21, pick(stone));
      m.box(1.81, j * 0.25, x, 0.21, 0.235, 0.48, pick(stone));
    }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      m.box(s * 1.7, 0.125, t * 1.7, 0.28, 2.61, 0.28, timber);
      m.box(s * 1.54, 2.5, t * 1.54, 0.21, 2.38, 0.21, wood);
    }
    for (let i = 0; i < 3; i++) {
      const y = [0.73, 2.28, 4.45][i],
        w = i < 2 ? 1.84 : 1.64;
      m.box(0, y, w * s, w * 2 + 0.12, 0.166, 0.155, wood);
      m.box(w * s, y, 0, 0.155, 0.166, w * 2, wood);
    }
  }
  m.box(0, 0, 1.847, 1.125, 1.74, 0.188, timber);
  m.box(0, 0, 1.962, 0.875, 1.57, 0.125, steel);
  for (let i = -2; i <= 2; i++) m.box(i * 0.15, 0.08, 2.031, 0.125, 1.4, 0.09375, 0x155366);
  m.box(0.25, 0.66, 2.09, 0.094, 0.125, 0.094, gold);
  for (let i = 0; i < 3; i++) m.box(0, 0.031, 2.38 - i * 0.185, 1.25, 0.09 + i * 0.1, 0.3125, pick(stone));
  for (const s of [-1, 1]) {
    m.box(s * 1.15, 1.19, 1.828, 0.47, 0.64, 0.188, steel);
    m.box(s * 1.15, 1.28, 1.94, 0.31, 0.44, 0.0625, 0xffbd4d, 0.32);
    m.box(s * 1.15, 1.46, 1.98, 0.41, 0.0625, 0.055, timber);
    m.box(s * 1.15, 1.19, 2, 0.063, 0.64, 0.063, timber);
    m.box(s * 1.06, 2.88, 1.633, 0.55, 0.78, 0.19, navy);
    for (const i of [-1, 1]) m.box(s * 1.06 + i * 0.094, 2.98, 1.746, 0.125, 0.53, 0.05, 0xffca60, 0.32);
    for (const y of [1, 3]) {
      const x = y === 1 ? 1.806 : 1.64;
      m.box(x, y, s * 0.91, 0.156, 0.93, 0.69, navy);
      for (const t of [-1, 1])
        for (let k = 0; k < 2; k++)
          m.box(x + 0.11, y + 0.12 + k * 0.34, s * 0.91 + t * 0.131, 0.06, 0.28, 0.216, 0xe9c075, 0.32);
      m.box(x + 0.125, y - 0.06, s * 0.91, 0.25, 0.125, 0.91, wood);
    }
    for (let k = -4; k <= 4; k++) {
      const l = k * 0.5625;
      if (Math.abs(k) > 1) m.box(l, 0, 2.495 * s, 0.125, 0.81, 0.125, timber);
      m.box(2.52 * s, 0, l, 0.125, 0.81, 0.125, timber);
      if (Math.abs(k) > 1) m.box(l, 0.74, 2.5 * s, 0.59, 0.09375, 0.148, oak);
      m.box(2.52 * s, 0.74, l, 0.156, 0.09375, 0.58, oak);
    }
  }
  for (let i = 0; i < 9; i++) {
    const w = 4.125 - i * 0.4375;
    m.box(0, 4.65 + i * 0.235, 0, w, 0.25, w, i % 2 ? 0x254560 : 0x2c5670);
    m.box(0, 4.65 + i * 0.235, 0, w + 0.09, 0.0625, w + 0.09, 0x153349);
    for (const s of [-1, 1])
      for (let j = -1; j <= 1; j++) m.box(j * w * 0.257, 4.65 + i * 0.235, w * 0.5 * s, 0.09375, 0.216, 0.09, 0x345875);
  }
  m.box(-1.07, 4.7, 0.65, 0.49, 1.75, 0.47, 0xb2583a);
  m.box(-1.07, 6.375, 0.65, 0.65, 0.155, 0.67, 0x74372b);
  m.box(0, 3.5, 1.96, 0.53, 0.53, 1.32, timber);

  return m;
}

/** Rotate about the local Z axis for a working mill. */
export function sails() {
  const m = new MicroModel();
  for (let side = 0; side < 4; side++) {
    const u = [1, -1, -1, 1][side],
      v = [1, 1, -1, -1][side];
    for (let i = 0; i <= 19; i++) {
      const x = i * 0.125 * u,
        y = i * 0.125 * v;
      m.box(x, y - 0.094, 2.59, 0.1875, 0.188, 0.1875, 0x69391f);
      m.box(x, y - 0.06, 2.697, 0.125, 0.125, 0.063, oak);
      if (i >= 6) {
        const tx = x - 0.5 * v,
          ty = y + 0.5 * u;
        m.box(tx, ty - 0.063, 2.59, 0.156, 0.156, 0.132, timber);
        if (i % 3 === 1) m.line(x, y, 2.59, tx, ty, 2.59, 0.094, wood);
        if (i >= 9 && i <= 18) {
          for (let j = 1; j < 4; j++) {
            const a = x - 0.125 * j * v,
              c = y + 0.125 * j * u;
            m.box(a, c - 0.095, 2.56, 0.22, 0.219, 0.063, i > 16 ? red : i % 3 ? cream : 0xe5c892);
          }
        }
      }
    }
  }
  m.box(0, -0.38, 2.71, 0.75, 0.75, 0.31, steel);
  m.box(0, -0.265, 2.922, 0.532, 0.53, 0.156, brass);
  m.box(0, -0.15, 3.05, 0.31, 0.31, 0.125, gold);

  return m;
}
