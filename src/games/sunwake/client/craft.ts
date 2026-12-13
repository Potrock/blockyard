import { Micro, MicroModel } from '@platform/art';

export const { steel, navy, teal, cream, white, brass, gold, red, timber, oak, wood, gardenNoise } = Micro.colors;
export const iron = 0x142b3b,
  bronze = 0x98502c,
  cedar = 0x6e3b2b,
  mahogany = 0x522f28,
  honey = 0xffc460,
  rope = 0xf1c479;
export const sea = 0x128795,
  vermilion = 0xe44426;

// Stacked crossed slabs give the corners one more step than a plain square.
export function bevel(
  m: MicroModel,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: number,
  cut: number,
  glow = 0,
) {
  m.box(x, y, z, w - 2 * cut, h, d, c, glow);
  m.box(x, y, z, w, h, d - 2 * cut, c, glow);
}

/** Face a fitting outwards on any of the four sides. */
export function face(m: MicroModel, side: number, x: number, z: number) {
  const u = [1, 0, -1, 0][side],
    v = [0, 1, 0, -1][side];
  return (a: number, y: number, b: number, w: number, h: number, d: number, color: number, glow = 0) => {
    m.box(x + u * a + v * b, y, z + u * b - v * a, u ? w : d, h, u ? d : w, color, glow);
  };
}

export type Front = ReturnType<typeof face>;

/** A four-pointed sun in relief. */
export function compass(f: Front, x: number, y: number, z: number, size: number, metal = gold, core = white) {
  const b = size / 14;
  for (let j = -6; j <= 6; j++) {
    const a = Math.abs(j),
      w = [13, 7, 5, 3, 1, 1, 1][a];
    f(x, y + (j - 0.5) * b, z, w * b, b, 0.105, metal);
  }
  f(x, y - b * 1.5, z + 0.05, 3 * b, b * 3, 0.12, core, 0.16);
}

/** Caged oil lamp, centred over the socket. */
export function lamp(m: MicroModel, x: number, y: number, z: number, s = 1) {
  const box = (h: number, w: number, t: number, c: number, glow = 0) => m.box(x, y + h * s, z, w * s, t * s, w * s, c, glow);
  box(0, 0.55, 0.12, iron);
  box(0.12, 0.44, 0.07, gold);
  box(0.19, 0.34, 0.47, 0xffaa29, 0.34);
  box(0.26, 0.375, 0.305, 0xffe786, 0.44);
  for (const u of [-1, 1])
    for (const v of [-1, 1]) m.box(x + u * 0.194 * s, y + 0.169 * s, z + v * 0.194 * s, 0.07 * s, 0.5 * s, 0.07 * s, steel);
  box(0.64, 0.49, 0.06, brass);
  box(0.7, 0.56, 0.074, steel);
  box(0.77, 0.4, 0.09, teal);
  box(0.86, 0.22, 0.1, gold);
}

export function barrel(m: MicroModel, x: number, y: number, z: number, s = 1) {
  for (let i = 0; i <= 5; i++) {
    const r = (i === 0 || i === 5 ? 0.85 : 0.98) * s;
    bevel(m, x, y + i * 0.2 * s, z, r, 0.2 * s, r, i === 0 || i === 5 ? timber : i % 2 ? 0xb96f3e : 0xc57e42, r * 0.22);
  }
  for (const t of [0.14, 0.91]) bevel(m, x, y + t * s, z, s * 1.05, s * 0.13, s * 1.05, steel, 0.24 * s);
  for (const a of [-1, 1]) {
    m.box(x + a * 0.17 * s, y + 0.21 * s, z + 0.48 * s, 0.07 * s, 0.72 * s, 0.055 * s, timber);
    m.box(x + a * 0.12 * s, y + 1.2 * s, z, 0.2 * s, 0.0625, 0.68 * s, oak);
  }
  m.box(x, y + 0.48 * s, z + 0.51 * s, 0.18 * s, 0.18 * s, 0.08 * s, brass);
}
