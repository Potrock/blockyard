import { MicroModel } from '@platform/art';
import { bevel, cream, gardenNoise, gold, honey, iron, navy, sea, steel, teal, vermilion, white } from './craft';

export function gull() {
  const m = new MicroModel(40);
  bevel(m, 0, -0.038, 0, 0.225, 0.193, 0.521, white, 0.049);
  m.box(0, -0.066, -0.236, 0.113, 0.125, 0.214, cream);
  m.box(0, 0.06, 0.199, 0.159, 0.17, 0.174, white);
  m.box(0, 0.086, 0.314, 0.082, 0.062, 0.121, gold);
  m.box(0, 0.14, 0.235, 0.179, 0.039, 0.049, iron);
  for (const s of [-1, 1]) {
    m.box(0.071 * s, -0.042, -0.28, 0.132, 0.064, 0.239, 0xc8d8df);
    for (let j = 0; j < 10; ++j) {
      const t = j * 0.1,
        x = s * (j + 1) * 0.079,
        y = 0.056 + 0.203 * Math.sin(t * 3.941);
      m.box(x, y, -0.174 * t, 0.118, 0.09, 0.26 - 0.127 * t, j < 6 ? 0xf5f0de : navy);
      m.box(x, y + 0.031, 0.065 - 0.152 * t, 0.108, 0.084, 0.129 - 0.074 * t, j < 8 ? white : iron);
      if (j > 3) m.box(x, y - 0.017, -0.18 - 0.122 * t, 0.079, 0.061, 0.196, j < 6 ? 0xa4c4d3 : steel);
    }
  }
  return m;
}

export function float() {
  const m = new MicroModel(64);
  for (let j = -6; j <= 6; j++) {
    const w = Math.sqrt(49 - j * j) * 0.057;
    const c = j === 0 ? navy : j === 1 ? honey : j < 1 ? white : vermilion;
    bevel(m, 0, 0.032 * j + 0.027, 0, w, 0.041, w, c, w * 0.19);
  }
  m.box(0, 0.229, 0, 0.066, 0.254, 0.067, steel);
  m.box(0, 0.403, 0, 0.112, 0.123, 0.112, 0xffce38, 0.33);
  m.box(0, 0.524, 0, 0.068, 0.05, 0.068, cream, 0.35);
  // The line joins the replicated float .31 m above its origin.
  m.box(0, 0.27, 0, 0.112, 0.074, 0.116, gold);
  return m;
}

export function fish(ocean: boolean) {
  const m = new MicroModel(40);
  const tone = ocean ? [0x124568, 0x087c9b, 0x24c7c2, 0x87edcb] : [0xb93429, 0xed4b23, 0xfa8228, 0xffb63c];
  const w = ocean ? 0.076 : 0.064;
  for (let j = -7; j <= 9; j++) {
    const t = (j - 1) / 8,
      r = Math.sqrt(1.04 - t * t) * w,
      x = j * w;
    const stripe = j === -3 || j === -2 || j === 4;
    m.box(x, -r * 2.62, 0, w + 0.012, r * 5.81, r * 4.62, stripe ? cream : tone[1]);
    m.box(x, -r * 3.193, 0, w + 0.012, r * 2, r * 3.43, stripe ? cream : tone[3]);
    m.box(x, -r * 1.43, 0, w + 0.012, r * 2.61, r * 4.94, stripe ? white : tone[2]);
    m.box(x, r * 2.21, 0, w + 0.016, r, r * 3.13, stripe ? cream : tone[0]);
    if (j >= -4 && j < 3) m.box(x, r * 2.88, 0, w + 0.014, w * (j + 6) * 0.252, 0.056, tone[2]);
  }
  for (let j = 0; j < 5; j++)
    m.box(-(j + 6) * w, -w * (j + 1) * 0.66, 0, w + 0.022, (j + 1) * 1.32 * w, 0.061, j < 4 ? tone[2] : tone[1]);
  for (const s of [-1, 1]) {
    m.box(0.431, 0.034, s * 0.129, 0.127, 0.125, 0.098, cream);
    m.box(0.442, 0.052, s * 0.162, 0.085, 0.087, 0.071, iron);
    m.box(0.461, 0.101, s * 0.196, 0.042, 0.043, 0.042, white);
    m.box(0.041, -0.073, 0.165 * s, 0.236, 0.116, 0.127, tone[0]);
    m.box(-0.086, -0.125, 0.222 * s, 0.171, 0.081, 0.113, tone[2]);
  }
  return m;
}

/** Three breaking curls. Leave most of the surface open to reflections and waves. */
export function current() {
  const m = new MicroModel(10);
  const { integer: ri } = gardenNoise(429);
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < 73; j++) {
      const t = j / 72,
        r = 1.414 + t * 5.777,
        a = k * 2.0944 + 4.225 * t,
        u = Math.cos(a),
        v = Math.sin(a);
      const x = r * u,
        z = r * v,
        w = (1 - t) * 0.734 + 0.33;
      const c = j < 8 ? teal : j < 22 ? 0x0b889b : 0x44c8cc;
      m.box(x, -0.087, z, w, 0.172, w, c);
      if (j > 16 && j % 9 !== 0)
        m.box(x + w * u * 0.49, 0, z + w * v * 0.49, w * 0.73, 0.131, w * 0.73, j % 5 ? 0xc1f5ed : 0x89dde1);
      if (j % 4 === 0) {
        const d = ri(6, 12) * 0.111;
        m.box(x + u * d, 0.016, z + v * d, 0.24, 0.116, 0.239, 0xd4fff7);
      }
    }
  }
  bevel(m, 0, -0.089, 0, 3.388, 0.163, 3.36, sea, 0.641);
  bevel(m, 0, -0.066, 0, 2.262, 0.181, 2.23, teal, 0.356);
  bevel(m, 0, 0, 0, 1.558, 0.116, 1.531, navy, 0.37);
  return m;
}
