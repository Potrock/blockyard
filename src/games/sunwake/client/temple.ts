import { Micro, MicroModel } from '@platform/art';
import { bevel, brass, compass, cream, face, gardenNoise, gold, honey, iron, lamp, navy, sea, steel, teal } from './craft';

const pale = 0xf6dfb0,
  ochre = 0xd7ab71,
  sand = 0xf0c98b,
  shade = 0xa37551;

/** Cloudstep's sun court. Four climbable terraces, a pair of flights at
 * the rear, fluted stone piers and a stepped roof of enamel and gold. */
export function temple(fine = true) {
  const m = new MicroModel(fine ? 10 : 4);
  const g = new Micro.Garden(m, 9183);
  const { pick, integer: ri } = gardenNoise(1231);
  const f = face(m, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const w = 17 - i * 2,
      d = 11 - i * 2;
    m.box(0, i, 0, w, 0.95, d, ochre);
    m.box(0, i + 0.817, 0, w + 0.07, 0.183, d + 0.07, pale);
    if (fine) {
      for (let j = -7 + i; j <= 7 - i; ++j)
        for (const s of [-1, 1]) {
          const c = pick([sand, 0xebc58a, 0xedc28b]);
          m.box(j - 0.05, i + 0.06, d * s * 0.5, 0.9, 0.612, 0.18, c);
          if (Math.abs(j) > 1) {
            m.box(j - 0.067, i + 0.598, d * s * 0.5, 0.906, 0.109, 0.268, pale);
            if (j % 2 === 0) m.box(j - 0.146, i + 0.211, (d * 0.5 + 0.1) * s, 0.443, 0.108, 0.113, 0xe4b274);
          }
          if (Math.abs(j) <= 1) {
            m.box(j, i + 0.088, d * s * 0.5, 0.994, 0.633, 0.244, teal);
            m.box(j, i + 0.516, (d * 0.5 + 0.11) * s, 1, 0.095, 0.184, gold);
          }
          if (j === 0) {
            m.box(0, i + 0.116, (d * 0.5 + 0.116) * s, 0.23, 0.453, 0.226, honey);
            for (const u of [-1, 1]) {
              m.box(u * 0.239, i + 0.213, (d * 0.5 + 0.117) * s, 0.266, 0.171, 0.122, gold);
              m.box(u * 1.326, i + 0.154, (d * 0.5 + 0.112) * s, 0.135, 0.332, 0.132, brass);
            }
          }
        }
      for (const s of [-1, 1]) {
        m.box(0, i + 0.741, d * s * 0.5, w, 0.119, 0.181, shade);
        m.box(w * s * 0.5, i + 0.741, 0, 0.138, 0.116, d, shade);
        for (let j = -5 + i; j <= 5 - i; j++)
          m.box(w * s * 0.5, i + 0.06, j, 0.132, 0.656, 0.913, pick([sand, 0xebc48c, pale]));
      }
    }
    for (const s of [-1, 1]) {
      const x = (w * 0.5 - 0.54) * s,
        z = d * 0.5 - 0.54;
      m.box(x, i, z, 1.144, 0.831, 1.146, navy);
      m.box(x, i + 0.653, z, 1.21, 0.198, 1.21, brass);
      m.box(x, i + 0.849, z, 1.127, 0.151, 1.127, gold);
      if (fine) {
        compass(f, x, i + 0.334, z + 0.685, 0.58);
        if (i === 0) g.fern(x - s * 0.287, i + 0.992, z - 0.08, 1.243);
        if (i === 1) lamp(m, x, i + 0.99, z);
        if (i === 2) g.moss(x, i + 0.98, z, 1.42);
      }
    }
  }
  for (const s of [-1, 1]) {
    m.box(s * 6.04, 3.871, -1, 4.99, 0.36, 1.33, navy);
    m.box(s * 6.04, 4.12, -1, 5.104, 0.16, 1.44, gold);
    for (let j = 0; j < 5; j++) {
      const x = s * (8 - j);
      m.box(x, 4.26, -1, 1, j + 0.74, 1, ochre);
      m.box(x, 4.881 + j, -1, 1, 0.119, 1.163, pale);
      m.box(x, 4.621 + j, -0.457, 0.872, 0.194, 0.182, sand);
      if (fine && j < 3) {
        g.moss(x, 4.947 + j, -1.291, 1.25);
        g.vine(x, 4.938 + j, -0.407, 0, ri(10, 23));
      }
    }
    for (const z of [-2, 2]) {
      const x = s * 4;
      for (const y of [4, 9]) {
        m.box(x, y, z, 2.92, 0.88, 0.91, sand);
        m.box(x, y + 0.831, z, 3.02, 0.155, 1.13, gold);
        m.box(x - s, y + 0.066, z, 0.84, 0.796, 1.125, navy);
        compass(f, x - s, y + 0.441, z + 0.61, 0.721);
        bevel(m, x, y, z, 1.74, 0.448, 1.74, teal, 0.17);
        bevel(m, x, y + 0.374, z, 1.582, 0.468, 1.586, brass, 0.175);
        bevel(m, x, y + 0.68, z, 1.441, 0.32, 1.435, gold, 0.14);
      }
      bevel(m, x, 4.965, z, 1.232, 4.082, 1.23, pale, 0.164);
      if (fine)
        for (const u of [-1, 1]) {
          for (const a of [-0.32, 0, 0.32]) {
            m.box(x + 0.627 * u, 5.265, z + a, 0.097, 3.417, 0.114, ochre);
            m.box(x + a, 5.265, z + 0.623 * u, 0.118, 3.417, 0.111, ochre);
          }
          m.box(x, 5.378, z + u * 0.611, 1.041, 0.107, 0.135, cream);
        }
      for (const [y, c] of [
        [5, navy],
        [5.199, gold],
        [8.64, brass],
        [8.82, teal],
      ])
        bevel(m, x, y, z, 1.341, 0.224, 1.32, c, 0.156);
    }
  }
  // A sea-glass relic in the colonnade. Daylight passes either side.
  m.box(0, 4, -1, 1.657, 0.361, 1.658, steel);
  m.box(0, 4.36, -1, 1.36, 0.267, 1.36, gold);
  bevel(m, 0, 4.59, -1, 1.018, 3.401, 1.025, teal, 0.12);
  for (const s of [-1, 1]) {
    m.box(0.42 * s, 4.83, -0.58, 0.147, 3.157, 0.148, brass);
    m.box(0, 4.86, -1 + s * 0.53, 0.22, 3.126, 0.089, 0x26dbcf, 0.25);
  }
  for (let j = -4; j <= 4; j++) {
    const w = 1.324 - 0.21 * Math.abs(j);
    bevel(m, 0, 8.346 + j * 0.145, -1, w, 0.162, w, j % 2 ? 0x42f7e9 : 0x15d5df, 0.087, 0.32);
  }

  for (let j = 0; j < 10; j++) {
    const w = 13.1 - j * 1.087,
      d = 7.24 - j * 0.322,
      y = 10 + j * 0.5;
    m.box(0, y, 0, w, 0.475, d, j % 3 ? navy : teal);
    m.box(0, y + 0.389, 0, w, 0.128, d, j % 2 ? brass : sea);
    m.box(0, y, 0, w + 0.133, 0.166, d + 0.14, j === 0 || j === 4 || j === 8 ? gold : iron);
    for (const s of [-1, 1]) {
      if (fine)
        for (let k = -Math.floor(w * 0.5); k <= Math.floor(w * 0.5); k++) {
          if (k % 2) m.box(k, y + 0.179, d * 0.5 * s, 0.45, 0.205, 0.146, j === 0 ? gold : sea);
        }
      m.box(s * w * 0.5, y + 0.12, 0, 0.37, 0.476, d + 0.194, gold);
      m.box(s * w * 0.5, y + 0.541, 0, 0.401, 0.107, d + 0.271, honey);
      const side = face(m, s < 0 ? 3 : 1, 0, 0);
      side(0, y + 0.065, w * 0.5 + 0.184, d - 0.347, 0.354, 0.147, teal);
      for (let i = -2; i <= 2; i++) {
        side(i * (d - 0.89) * 0.221, y + 0.161, w * 0.5 + 0.25, 0.165, 0.153, 0.127, j % 2 ? honey : 0x78eac8);
      }
    }
  }
  for (const [r, z, c] of [
    [2.22, 3.124, iron],
    [2.03, 3.408, gold],
    [1.782, 3.54, teal],
    [1.55, 3.65, navy],
  ]) {
    f(0, 12.46 - r, z, r * 1.104, r * 2, 0.325, c);
    f(0, 12.46 - r * 0.553, z, r * 2, r * 1.106, 0.329, c);
    f(0, 12.46 - r * 0.804, z, r * 1.609, r * 1.61, 0.327, c);
  }
  compass(f, 0, 12.46, 3.897, 3.24, honey, 0x76fff3);
  for (let j = 0; j < 16; j++) {
    const a = (j * Math.PI) / 8;
    f(1.678 * Math.cos(a), 12.346 + 1.678 * Math.sin(a), 3.787, 0.21, 0.217, 0.204, honey);
  }
  bevel(m, 0, 15, 0, 3.594, 0.263, 4.421, navy, 0.364);
  bevel(m, 0, 15.26, 0, 3.034, 0.175, 3.929, gold, 0.32);
  for (const s of [-1, 1]) {
    lamp(m, s * 1.048, 15.42, 0, 1.067);
    for (const v of [-1, 1]) {
      m.box(s * 5.745, 9.67, v * 2, 0.632, 0.498, 0.62, navy);
      m.box(s * 5.745, 9.53, v * 2, 0.536, 0.178, 0.52, gold);
      m.box(s * 5.745, 8.821, v * 2, 0.456, 0.741, 0.45, 0xffba43, 0.32);
      m.box(s * 5.745, 8.656, v * 2, 0.59, 0.201, 0.59, steel);
    }
    if (!fine) continue;
    for (let j = 0; j < 5; j++) {
      const x = s * (6.088 - j),
        y = 10.53 + j,
        z = 3.459 - j * 0.32;
      g.moss(x, y - 0.04, z, 1.74);
      g.fern(x, y + 0.28, z, 1.11);
      if (j % 2 === 0) g.vine(x, y + 0.37, z + 0.37, 0, ri(12, 27));
    }
  }
  return m;
}
