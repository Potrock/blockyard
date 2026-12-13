import { Micro, MicroModel } from '@platform/art';
import { bevel, brass, compass, face, gardenNoise, gold, honey, lamp, navy, steel, teal } from './craft';

const red = [0xa85747, 0xc57356, 0xdc895d, 0xe7996d, 0xf3ac7d, 0xffcd91];
const coral = [0xa82f47, 0xce334b, 0xec4f46, 0xfa7551, 0xffb168];

/** Branching staghorn coral, with a lighter tip on each fork. */
export function fan(m: MicroModel, x: number, y: number, z: number, r: number, seed: number) {
  const { integer: ri } = gardenNoise(seed + 97);
  for (let i = -2; i <= 2; i++) {
    const s = i < 0 ? -1 : 1;
    const cx = x + i * 0.26 * r,
      h = (ri(8, 12) - Math.abs(i) * 1.7) * 0.1 * r;
    const v = z + ri(-3, 3) * 0.07 * r;
    m.line(x, y, z, cx, y + h * 0.48, v, Math.max(1 / m.resolution, 0.133 * r), coral[1]);
    m.box(cx, y + 0.414 * h, v, 0.142 * r, 0.57 * h, 0.137 * r, coral[2]);
    m.box(cx, y + h * 0.92, v, 0.162 * r, 0.16 * r, 0.146 * r, coral[4]);
    m.box(cx + s * 0.081 * r, y + 0.624 * h, v + 0.054 * r, 0.238 * r, 0.122 * r, 0.134 * r, coral[2]);
    m.box(cx + s * 0.16 * r, y + 0.694 * h, v + 0.085 * r, 0.101 * r, 0.125 * r, 0.125 * r, coral[3]);
  }
}

/** Weathered keystones under a shelf of sea grapes and bougainvillea. */
export function arch(fine = true) {
  const m = new MicroModel(fine ? 10 : 4);
  const g = new Micro.Garden(m, 900);
  const { pick, integer: ri } = gardenNoise(417);
  for (const s of [-1, 1]) {
    for (let j = -2; j <= 9; j++) {
      const a = j < 0 ? 0 : j;
      const x = s * (7 - Math.floor((a * a) / 19)),
        w = 1 + Number(j < 3 || j > 7);
      for (let i = -w; i <= w; i++) {
        const c = j < 0 ? red[0] : j % 5 === 3 ? red[4] : red[2];
        m.box(x + i, j, 0, 1, 1, 3, c);
        for (const b of [-1, 1]) {
          const z = b * 1.45;
          const colour = red[ri(1, 3) + (j % 5 === 3 ? 1 : 0)];
          m.box(x + i, j, z, 1, 0.961, 0.31, colour);
          if (!fine) continue;
          m.box(x + i, j + 0.05, z + b * 0.129, 1.01, 0.24, ri(3, 6) * 0.1, pick([c, colour, red[1]]));
          if (ri(0, 3) === 1) m.box(x + i + 0.061, j + 0.68, z + 0.103 * b, 0.675, 0.15, 0.425, red[4]);
          if (Math.abs(i) === w) {
            m.box(x + i + 0.27 * Math.sign(i), j + 0.17, b * 0.81, 0.821, 0.629, 1.86, colour);
            m.box(x + i + 0.22 * Math.sign(i), j + 0.75, b * 0.81, 0.836, 0.198, 1.813, red[3]);
          }
        }
      }
      if (j === 1 || j === 4 || j === 7) {
        const u = x + s * 1.12;
        bevel(m, u, j - 0.12, 1.783, 2.26, 0.48, 1.211, red[1], 0.21);
        bevel(m, u, j + 0.26, 1.782, 2.12, 0.236, 1.14, red[4], 0.17);
        fan(m, u, j + 0.441, 2.01, ri(10, 15) / 10, 731 + j * s);
        if (fine) g.fern(u - s * 0.69, j + 0.47, 1.987, 1.12);
      }
    }
    for (let i = 0; i < 5; ++i) {
      const x = s * (i + 1),
        h = i > 2 ? 10.63 : 11;
      bevel(m, x, 9, 0, 1.485, h - 8.923, 3.453, red[3], 0.19);
      m.box(x, h - 0.383, 0, 1.286, 0.443, 3.732, red[4]);
      m.box(x, h, 0, 1.36, 0.611, 3.82, 0x44773c);
      m.box(x, h + 0.522, 0, 1.33, 0.28, 3.79, 0x89b93e);
    }
  }
  m.box(0, 8.475, 0, 3.307, 2.52, 3.23, red[2]);
  m.box(0, 8, 0, 1.425, 3.8, 3.344, red[4]);
  m.box(0, 11.388, 0, 2, 0.61, 3.727, 0x81b339);
  // A sun above the passage. The lantern hangs from the saddle on its underside.
  for (const side of [0, 2]) {
    const f = face(m, side, 0, 0);
    for (const [r, z, c] of [
      [1.42, 1.795, steel],
      [1.201, 1.98, brass],
      [1.05, 2.15, teal],
    ]) {
      f(0, 9.535 - r, z, r * 1.21, r * 2, 0.31, c);
      f(0, 9.535 - r * 0.606, z, r * 2, r * 1.22, 0.31, c);
    }
    compass(f, 0, 9.535, 2.351, 2.19, honey);
  }
  m.box(0, 7.91, 1.04, 1.03, 0.304, 1.194, navy);
  m.box(0, 7.813, 1.04, 0.67, 0.168, 0.79, gold);
  lamp(m, 0, 6.938, 1, 0.971);
  for (let i = -9; i <= 9; i++) {
    const x = i * 0.52,
      y = 11.695 - 0.51 * Number(Math.abs(i) > 6),
      z = ri(-3, 5) * 0.23;
    const r = ri(14, 24) * 0.1;
    g.moss(x, y, z, r);
    if (Math.abs(i) > 1) {
      g.moss(x, y, -1.42, r);
      g.vine(x, y + 0.32, -2.012, 0, ri(9, 31), -1);
      if (i % 2)
        for (let j = 0; j < (fine ? 6 : 2); j++) {
          const xx = x + ri(-4, 4) * 0.133,
            h = y + ri(-3, 4) * 0.15;
          m.box(xx, h, -1.914, 0.538, 0.492, 0.614, 0x388532);
          m.box(xx, h + 0.236, -2.154, 0.425, 0.336, 0.327, j % 2 ? 0xff704d : 0xe94b63);
          m.box(xx, h + 0.526, -2.215, 0.26, 0.144, 0.176, 0xffad71);
        }
    }
    if (!fine) continue;
    g.fern(x, y + 0.44, z - 0.26, r * 0.87);
    if (Math.abs(i) < 2) continue;
    g.moss(x, y, 1.69, r * 0.819);
    g.vine(x, y + 0.214, 2.016, 0, ri(9, 36));
    if (i % 3) {
      for (let j = 0; j < 8; j++) {
        const u = x + ri(-5, 5) * 0.121,
          v = 1.98 + ri(-2, 2) * 0.13,
          h = y + ri(-3, 4) * 0.129;
        m.box(u, h, v, 0.463, 0.43, 0.38, 0x3b8446);
        m.box(u, h + 0.226, v + 0.082, 0.354, 0.296, 0.39, pick([0xf24150, 0xff7553, 0xe9426a]));
        m.box(u + 0.034, h + 0.46, v + 0.203, 0.2, 0.121, 0.16, 0xff9b6d);
      }
    }
  }
  for (const s of [-1, 1])
    for (const j of [1, 5, 8]) {
      const x = s * (7.33 - Math.floor((j * j) / 19));
      bevel(m, x, j - 0.446, -1.833, 2.22, 0.517, 1.415, red[3], 0.21);
      bevel(m, x, j - 0.092, -1.827, 2.39, 0.178, 1.46, red[4], 0.22);
      fan(m, x, j + 0.05, -2.024, 1.371, 371 + j * s);
      g.moss(x + s * 0.672, j + 0.035, -1.955, 1.35);
    }
  return m;
}
