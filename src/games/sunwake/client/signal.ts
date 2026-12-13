import { MicroModel } from '@platform/art';
import {
  bevel,
  brass,
  bronze,
  cedar,
  compass,
  cream,
  face,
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
  white,
  wood,
} from './craft';

/** The existing prop turns about local Z. Raised stretchers keep the canvas
 * readable against the tiled roof and clear the face of the clock. */
export function vanes() {
  const m = new MicroModel(20);
  for (let k = 0; k < 4; k++) {
    const u = [1, 0, -1, 0][k],
      v = [0, 1, 0, -1][k];
    const box = (a: number, b: number, z: number, w: number, h: number, d: number, c: number) =>
      m.box(u * a - v * b, u * b + v * a - (u ? h : w) * 0.5, z, u ? w : h, u ? h : w, d, c);
    box(2.71, 0, 0.224, 5.51, 0.235, 0.226, mahogany);
    box(2.722, 0, 0.361, 5.556, 0.126, 0.116, wood);
    box(3.147, 1.15, 0.245, 4.539, 0.16, 0.169, timber);
    for (let i = 0; i < 8; i++) {
      const a = 1 + i * 0.555;
      box(a, 0.579, 0.21, 0.136, 1.373, 0.188, cedar);
      box(a, 0.58, 0.324, 0.087, 1.292, 0.09, oak);
      box(a, 0, 0.412, 0.151, 0.151, 0.09, i % 2 ? brass : gold);
      if (i === 7) continue;
      for (let j = 0; j < 6; j++) {
        const z = 0.134 + 0.079 * Math.sin(j * 0.61);
        box(a + 0.28, 0.17 + j * 0.16, z, 0.528, 0.167, 0.125, i === 5 ? teal : i === 6 ? sea : j === 4 ? cream : white);
      }
    }
    box(5.333, 0.49, 0.225, 0.232, 1.495, 0.231, brass);
    box(5.395, 0.49, 0.37, 0.144, 1.431, 0.161, gold);
    for (const j of [1, 4, 6]) box(1.1 + j * 0.534, 0.577, 0.214, 0.065, 0.98, 0.21, 0xe9c78c);
  }
  m.box(0, -0.301, -0.369, 0.61, 0.61, 1.299, cedar);
  const front = face(m, 0, 0, 0);
  for (const [r, z, c] of [
    [0.725, 0.437, iron],
    [0.615, 0.591, brass],
    [0.493, 0.694, navy],
  ]) {
    front(0, -r * 0.59, z, r * 2, r * 1.18, 0.186, c);
    front(0, -r, z, r * 1.18, r * 2, 0.186, c);
  }
  compass(front, 0, 0, 0.853, 0.984, honey);
  return m;
}

export function court() {
  const m = new MicroModel(20);
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      const x = 2 * u,
        z = 2 * v;
      // Leave a microvoxel around the two solid cells, even in the gaps
      // between the metal bands. Coplanar faces shimmer next to the altar.
      m.box(x, 0, z, 1.087, 2.058, 1.087, navy);
      for (const [y, c, w] of [
        [0, iron, 1.221],
        [0.17, teal, 1.131],
        [0.327, brass, 1.065],
        [1.211, teal, 1.089],
        [1.381, brass, 1.197],
        [1.52, gold, 1.248],
        [1.714, steel, 1.083],
        [1.937, honey, 1.147],
      ]) {
        m.box(x, y, z, w, 0.176, w, c);
      }
      for (const side of [0, 1, 2, 3]) {
        const f = face(m, side, x, z);
        f(0, 0.611, 0.53, 0.502, 0.457, 0.115, teal);
        compass(f, 0, 0.864, 0.618, 0.637, gold);
      }
      lamp(m, x, 2.099, z, 0.588);
      m.box(x * 0.761, 0.006, z * 0.761, 0.231, 0.055, 0.228, gold);
    }
  for (const a of [0, 1, 2, 3]) {
    const f = face(m, a, 0, 0);
    f(0, 0.002, 1.842, 1.039, 0.038, 1.272, teal);
    f(0, 0.004, 2.18, 0.83, 0.036, 0.065, gold);
    for (const s of [-1, 1]) {
      f(s * 0.49, 0.007, 1.7, 0.094, 0.04, 1.634, gold);
      f(s * 0.81, 0.01, 1.27, 0.47, 0.031, 0.179, bronze);
    }
  }
  return m;
}

/** Lower stand and the four open claws. Both states share the same geometry. */
export function signal(lit = false) {
  const m = new MicroModel(32);
  const glass = lit ? 0x35f9ea : sea,
    shine = lit ? 0.374 : 0;
  for (const [y, h, w, c] of [
    [0, 0.144, 2.12, iron],
    [0.144, 0.105, 2.07, brass],
    [0.244, 0.111, 1.899, gold],
    [0.344, 0.173, 1.683, steel],
    [0.503, 0.122, 1.43, brass],
    [0.61, 0.55, 1.225, navy],
    [1.08, 0.126, 1.337, gold],
    [1.205, 0.144, 1.56, teal],
    [1.328, 0.182, 1.752, steel],
    [1.52, 0.124, 1.968, brass],
    [1.635, 0.137, 2.066, honey],
    [1.76, 0.086, 2.073, iron],
  ])
    bevel(m, 0, y, 0, w, h, w, c, w * 0.224);
  for (let side = 0; side < 4; side++) {
    const f = face(m, side, 0, 0);
    for (let j = -2; j <= 2; j++) {
      f(0.176 * j, 0.65, 0.596, 0.104, 0.399, 0.089, glass, shine);
      f(j * 0.225, 1.39, 0.902, 0.115, 0.131, 0.079, j % 2 ? honey : glass, shine);
      f(j * 0.263, 1.79, 0.964, 0.119, 0.13, 0.123, brass);
    }
    f(0, 1.213, 0.79, 0.602, 0.611, 0.33, navy);
    compass(f, 0, 1.528, 1.017, 0.712, honey, lit ? 0x58ffff : cream);
  }
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const r = 0.52 + 0.04 * j,
          w = 0.298 - 0.021 * j;
        m.box(r * u, 1.826 + 0.119 * j, r * v, w, 0.139, w, j === 0 || j === 4 ? navy : gold);
        m.box((r + 0.063) * u, 1.842 + 0.119 * j, (r + 0.066) * v, 0.128, 0.13, 0.124, brass);
      }
      m.box(0.798 * u, 2.621, 0.798 * v, 0.205, 0.151, 0.199, lit ? 0xffeb92 : honey, shine);
    }
  for (let j = 0; j < 4; j++) {
    const w = 1.77 - 0.32 * j;
    bevel(
      m,
      0,
      1.83,
      0,
      w,
      0.068 + j * 0.014,
      w,
      lit ? [sea, 0x35cbd8, 0x7dfff3, 0xffe76d][j] : [teal, navy, steel, iron][j],
      0.186,
      shine,
    );
  }
  return m;
}

export function gem() {
  const m = new MicroModel(32);
  for (let j = -11; j <= 11; j++) {
    const r = 0.574 - Math.abs(j) * 0.046;
    bevel(m, 0, (j - 0.5) * 0.079, 0, r * 2, 0.083, r * 2, j === 0 ? brass : j < 0 ? 0xfa671a : 0xffa21a, 0.321 * r, 0.396);
    for (const s of [-1, 1]) {
      m.box(0, (j - 0.5) * 0.079, r * s, 0.116, 0.081, 0.076, 0xffed67, 0.65);
      m.box(r * s, (j - 0.5) * 0.079, 0, 0.083, 0.079, 0.115, 0xffe24b, 0.56);
    }
  }
  return m;
}

/** A tide dial facing the ship approaching from Cloudstep. */
export function millDial() {
  const m = new MicroModel(16);
  const f = face(m, 0, 0, 0);
  for (const s of [-1, 1]) {
    // Short rippling lengths of cloth hang from the beam.
    f(s * 2.841, 7.08, 0.486, 0.128, 0.15, 1.01, brass);
    f(s * 2.84, 7.041, 0.982, 0.83, 0.118, 0.16, wood);
    for (let i = 0; i < 23; i++) {
      const z = 0.962 + 0.143 * Math.sin(0.445 * i);
      f(s * 2.84, 6.86 - 0.23 * i, z, 0.711, 0.24, 0.174, i === 2 || i === 3 || i === 20 ? honey : i % 4 ? teal : sea);
      for (const t of [-1, 1]) f(s * 2.841 + t * 0.319, 6.86 - 0.23 * i, z + 0.106, 0.082, 0.24, 0.098, sea);
    }
    compass(f, s * 2.844, 4.765, 1.066, 0.681);
    for (const y of [2.98, 6.98]) {
      f(0, y, 0.304, 5.741, 0.266, 0.381, cedar);
      f(0, y + 0.204, 0.38, 5.871, 0.135, 0.386, oak);
      f(s * 1.82, y + 0.296, 0.34, 0.276, 0.157, 0.412, gold);
    }
  }
  f(0, 4.66, 0.44, 2.448, 4.39, 1.04, timber);
  const y = 7.221;
  for (const [r, z, c] of [
    [2.29, 0.78, iron],
    [2.13, 1.031, gold],
    [2.016, 1.168, navy],
    [1.738, 1.235, brass],
    [1.596, 1.34, cream],
  ]) {
    for (let i = -12; i <= 12; i++) {
      const h = Math.sqrt(1 - (i / 12.36) ** 2);
      f((i * r) / 12.51, y - r * h, z, r / 12 + 0.018, 2 * r * h, 0.386, c);
    }
  }
  for (let j = 0; j < 24; j++) {
    const a = (Math.PI * j) / 12,
      x = Math.cos(a),
      v = Math.sin(a);
    f(1.916 * x, y + 1.916 * v - 0.08, 1.402, 0.139, 0.168, 0.115, j % 2 ? brass : honey);
    if (j % 2 === 0) f(1.367 * x, y + 1.367 * v - 0.092, 1.592, 0.182, 0.192, 0.12, steel);
  }
  m.line(0, y, 1.7, -0.767, y + 0.795, 1.7, 0.173, navy);
  m.line(0, y, 1.719, 1.213, y + 0.505, 1.719, 0.132, teal);
  f(0, y - 0.259, 1.826, 0.534, 0.52, 0.23, brass);
  f(0, y - 0.134, 1.965, 0.258, 0.261, 0.14, honey);
  return m;
}
