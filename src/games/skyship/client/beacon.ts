import { MicroModel, Micro } from '@platform/art';

const { steel, teal, navy, gold, brass, cream } = Micro.colors;
const tile = [0xf25c25, 0x1a9db5, 0x629833, 0x5662b2, 0xd35065];
const shadow = [0xa02e29, 0x105374, 0x306336, 0x262f68, 0x8e2543];
const sand = 0xf1d4a3;
const lights = 0x97f4db;
const sides = [-1, 1];

/** The origin is the ground under the pad. The four openings are clear
 * from the edges of the island all the way to the beacon. */
export function beacon(i: number) {
  const m = new MicroModel(16);
  const bright = tile[i],
    dim = shadow[i];
  const slab = (y: number, width: number, h: number, c: number, light = 0) => m.box(0, y, 0, width, h, width, c, light);
  slab(0, 3.125, 1.0625, navy);
  slab(0.125, 3.25, 0.25, teal);
  slab(0.75, 3.25, 0.1875, brass);
  slab(0.875, 3.25, 0.125, gold);
  slab(1, 2.875, 0.0625, sand);
  slab(1, 2.625, 0.0625, steel);
  for (const u of sides)
    for (let j = 0; j < 6; j++) {
      const w = 1.625 - j * 0.25;
      m.box(u * j * 0.1875, 1, 0, 0.1875, 0.0625, w, cream);
      m.box(0, 1, u * j * 0.1875, w, 0.0625, 0.1875, cream);
    }
  slab(1, 1, 0.0625, gold);
  slab(1, 0.75, 0.0625, bright, 0.38);
  slab(1, 0.375, 0.0625, 0xffefa8, 0.74);
  for (const a of sides)
    for (const b of sides) {
      const x = a * 2,
        z = b * 2;
      const cap = (y: number, w: number, h: number, c: number) => m.box(x, y, z, w, h, w, c);
      cap(0, 1.125, 5.125, sand);
      cap(0, 1.375, 0.375, steel);
      cap(0.375, 1.25, 0.5, navy);
      cap(0.8125, 1.375, 0.125, gold);
      cap(0.9375, 1.25, 0.125, brass);
      cap(1.125, 1.125, 2.875, 0xffedc1);
      cap(4, 1.25, 0.25, dim);
      cap(4.25, 1.375, 0.125, gold);
      cap(4.375, 1.5, 0.625, teal);
      for (const s of sides) {
        m.box(x + s * 0.5625, 1.25, z, 0.125, 2.625, 0.375, brass);
        m.box(x, 1.25, z + s * 0.5625, 0.375, 2.625, 0.125, brass);
        m.box(x + s * 0.5625, 1.5, z, 0.125, 2.125, 0.25, bright);
        m.box(x, 1.5, z + s * 0.5625, 0.25, 2.125, 0.125, bright);
        m.box(x + s * 0.5625, 2.375, z, 0.1875, 0.375, 0.375, gold);
        m.box(x, 2.375, z + s * 0.5625, 0.375, 0.375, 0.1875, gold);
      }
      for (let n = 0; n < 5; n++) {
        m.box(x - a * (0.75 + n * 0.125), 4.25 + n * 0.125, z, 0.25, 0.75 - n * 0.125, 0.75, navy);
        m.box(x, 4.25 + n * 0.125, z - b * (0.75 + n * 0.125), 0.75, 0.75 - n * 0.125, 0.25, navy);
      }
      cap(6, 1, 0.375, dim);
      cap(6.375, 0.625, 0.25, bright);
      cap(6.625, 0.25, 0.375, gold);
      m.box(a * 0.5625, 4, b * 0.5625, 0.1875, 1.125, 0.1875, brass);
    }
  // An exposed central lens changes with the real lamp block.
  slab(3.625, 0.4375, 0.125, bright, 0.3);
  slab(3.75, 0.75, 0.125, navy);
  slab(3.875, 1.375, 0.1875, gold);
  slab(4.875, 1.375, 0.125, steel);
  slab(4.9375, 5.25, 0.875, teal);
  slab(5, 5.625, 0.1875, gold);
  slab(5.1875, 5.5, 0.3125, dim);
  slab(5.5, 5.625, 0.5625, bright);
  slab(5.625, 5.75, 0.125, dim);
  slab(5.875, 5.875, 0.125, gold);
  for (let j = 0; j < 6; j++) {
    const w = 5.5 - j * 0.4375;
    slab(6 + j * 0.1875, w, 0.1875, bright);
    slab(6 + j * 0.1875, w + 0.125, 0.0625, dim);
  }
  slab(7.125, 3.25, 0.1875, navy);
  slab(7.3125, 2.625, 0.125, gold);
  slab(7.4375, 1.875, 0.25, teal);
  slab(7.6875, 1.25, 0.375, steel);
  slab(8.0625, 1.5, 0.25, gold);
  slab(8.3125, 1.125, 0.875, bright, 0.36);
  for (const a of sides) for (const b of sides) m.box(a * 0.5, 8.3125, b * 0.5, 0.25, 0.875, 0.25, navy);
  slab(9.1875, 1.5, 0.1875, gold);
  slab(9.375, 0.9375, 0.25, navy);
  slab(9.625, 0.4375, 0.375, gold);
  return m;
}

/** One shared luminous overlay for all lit stops. */
export function fire() {
  const m = new MicroModel(16);
  for (const [y, w, h] of [
    [1.07, 0.75, 0.063],
    [4.0625, 1.0625, 0.8125],
    [8.3125, 1.1875, 0.875],
  ]) {
    m.box(0, y, 0, w, h, w, lights, 0.86);
    m.box(0, y + h * 0.25, 0, w + 0.0625, h * 0.5, w + 0.0625, 0xfaffb4, 0.96);
  }
  for (const s of sides) {
    m.box(s * 1.5, 0.5, 0, 0.25, 0.125, 3, lights, 0.9);
    m.box(0, 0.5, s * 1.5, 3, 0.125, 0.25, lights, 0.9);
    for (let j = 0; j < 8; j++) {
      const w = (8 - j) * 0.125;
      m.box(0, 10.5 + s * 0.125 * j, 0, w, 0.125, w, j < 5 ? lights : cream, 0.88);
    }
  }
  return m;
}
