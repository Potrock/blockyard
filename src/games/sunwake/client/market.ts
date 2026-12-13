import { MicroModel } from '@platform/art';
import {
  bevel,
  brass,
  cedar,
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
  rope,
  sea,
  steel,
  teal,
  timber,
  vermilion,
  white,
  wood,
} from './craft';

function sign(m: MicroModel, fish: boolean) {
  const f = face(m, 0, 0, 2.8);
  for (const side of [-1, 1]) {
    f(side * 0.5, 3.22, 0, 0.067, 0.74, 0.077, brass);
    f(side * 0.5, 3.62, 0, 0.112, 0.11, 0.11, gold);
  }
  const y = 3.03;
  f(0, y - 0.39, 0, 1.72, 0.83, 0.18, timber);
  f(0, y - 0.57, 0, 1.33, 1.18, 0.19, cedar);
  for (const [d, c] of [
    [0, gold],
    [0.098, navy],
  ]) {
    f(0, y - 0.32 + d, 0.084 + d, 1.6 - d * 2, 0.7 - 2 * d, 0.118, c);
    f(0, y - 0.49 + d, 0.084 + d, 1.18 - d * 2, 1 - 2 * d, 0.128, c);
  }
  if (fish) {
    f(0.086, y - 0.094, 0.27, 0.91, 0.265, 0.121, 0x7ce4d2);
    f(0.097, y - 0.178, 0.27, 0.605, 0.45, 0.125, white);
    f(-0.38, y - 0.131, 0.27, 0.175, 0.302, 0.121, 0x7ce4d2);
    f(-0.52, y - 0.199, 0.27, 0.142, 0.46, 0.121, 0x7ce4d2);
    f(0.313, y + 0.094, 0.356, 0.108, 0.105, 0.125, navy);
    f(-0.03, y - 0.088, 0.34, 0.125, 0.26, 0.062, gold);
  } else {
    for (const s of [-1, 1]) {
      f(0.2 * s, y - 0.183, 0.21, 0.375, 0.327, 0.19, vermilion);
      f(0.2 * s, y - 0.138, 0.26, 0.261, 0.381, 0.184, 0xff6a25);
      f(0.36 * s, y + 0.165, 0.22, 0.285, 0.129, 0.164, 0x78c841);
    }
    f(0, y - 0.266, 0.33, 0.333, 0.478, 0.114, honey);
    f(0, y - 0.188, 0.37, 0.481, 0.296, 0.121, gold);
    f(0.07, y + 0.213, 0.27, 0.244, 0.174, 0.145, 0xb1dc58);
  }
}

function produce(m: MicroModel, fish: boolean) {
  const { pick } = gardenNoise(4319);
  for (let i = -1; i <= 1; i++) {
    const x = i * 1.02;
    m.box(x, 1, 0.02, 1, 0.155, 0.9, fish ? 0xc2f4e9 : mahogany);
    for (const s of [-1, 1]) {
      m.box(x + s * 0.473, 1, 0.02, 0.069, 0.316, 1, wood);
      m.box(x, 1, 0.02 + s * 0.445, 1, 0.278, 0.096, oak);
      m.box(x + s * 0.401, 1.1, 0.55, 0.081, 0.088, 0.055, steel);
    }
    if (fish) {
      for (const j of [-1, 0, 1]) {
        const u = x + j * 0.284,
          h = 1.17 + (j % 2 ? 0.06 : 0);
        m.box(u, h, -0.053, 0.166, 0.24, 0.526, j === 0 ? 0x4488ad : teal);
        m.box(u, h, 0.132, 0.168, 0.159, 0.39, 0x78cfcc);
        m.box(u, h + 0.057, -0.319, 0.214, 0.196, 0.112, 0x11a0b8);
        m.box(u, h + 0.16, 0.128, 0.19, 0.154, 0.158, 0x8cdae0);
        m.box(u + 0.072, h + 0.188, 0.17, 0.075, 0.075, 0.088, iron);
      }
    } else {
      const tones = [
        [0x8bbd32, 0xbcd947],
        [0xf84a27, 0xe84629],
        [0xfa9527, 0xffbc22],
      ][i + 1];
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const u = x + 0.26 * j,
            v = 0.017 + k * 0.232,
            h = 1.14 + (k === 1 ? 0.02 : 0.12);
          const color = pick(tones);
          m.box(u, h, v, 0.215, 0.24, 0.215, color);
          m.box(u, h + 0.054, v, 0.287, 0.142, 0.256, color);
          if ((j + k) % 2 === 0) m.box(u + 0.054, h + 0.22, v, 0.185, 0.08, 0.105, 0x3c913d);
        }
      m.box(x, 1.48, -0.035, 0.275, 0.23, 0.234, tones[1]);
      m.box(x - 0.09, 1.67, -0.015, 0.192, 0.11, 0.108, 0x509c34);
    }
  }
}

export function market(cool: boolean, fine = true) {
  const m = new MicroModel(fine ? 24 : 8);
  const accent = cool ? sea : vermilion;
  const trim = cool ? teal : 0xc13720;
  const light = cool ? 0x30aaba : 0xff723d;
  const back = cool ? 0x1a5460 : 0x913120;
  for (const s of [-1, 1])
    for (const v of [-1, 1]) {
      const x = s * 2,
        z = v;
      bevel(m, x, 0.005, z, 0.475, 3.65, 0.475, timber, 0.079);
      m.box(x, 0.75, z, 0.422, 2.69, 0.502, wood);
      for (const h of [0.05, 2.79, 3.34]) {
        m.box(x, h, z, 0.58, 0.24, 0.58, steel);
        m.box(x, h + 0.16, z, 0.606, 0.066, 0.606, brass);
      }
      m.box(x, 0.26, z, 0.66, 0.42, 0.66, cedar);
      m.box(x, 0.57, z, 0.7, 0.137, 0.7, navy);
      if (fine) {
        m.line(x, 2.45, z, x - s * 0.629, 3.195, z, 0.17, timber);
        m.line(x, 2.45, z, x, 3.192, z + v * 0.782, 0.19, wood);
        m.box(x, 0.891, z + v * 0.256, 0.185, 1.65, 0.065, oak);
        m.box(x, 2.83, z + 0.32 * v, 0.111, 0.108, 0.08, gold);
      }
    }
  // Coopered base and the lamp grilles on both ends of the counter.
  for (let i = -6; i <= 6; i++) m.box(i * 0.367, 0.03, 0, 0.358, 0.841, 0.868, i % 2 ? timber : wood);
  m.box(0, 0.124, 0, 4.84, 0.127, 0.934, cedar);
  m.box(0, 0.76, 0, 5, 0.23, 1.09, mahogany);
  m.box(0, 0.891, 0, 5.147, 0.116, 1.122, oak);
  for (const s of [-1, 1]) {
    lamp(m, s * 2, 1, 0.018, 0.951);
    m.box(0, 3.226, s, 4.72, 0.316, 0.322, mahogany);
    m.box(s * 2, 3.211, -0.043, 0.31, 0.354, 4.38, cedar);
    m.box(s * 2, 3.212, 2.55, 0.42, 0.411, 0.224, gold);
  }
  produce(m, cool);
  // Curved ribs and pulled canvas, with a double seam on the peak.
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.772,
      c = i % 2 ? accent : cream;
    for (let j = -9; j <= 9; j++) {
      const t = j / 9,
        y = 4.72 - 1.24 * Math.abs(t) * (1.19 - 0.19 * Math.abs(t));
      const z = 0.075 + t * 2.406;
      m.box(x, y, z, 0.782, 0.208, 0.383, c);
      m.box(x, y - 0.121, z, 0.782, 0.132, 0.34, i % 2 ? trim : 0xffe4ad);
      if (fine) m.box(x - 0.33, y + 0.111, z, 0.094, 0.161, 0.357, i % 2 ? light : white);
    }
    for (const s of [-1, 1]) {
      const z = 0.075 + s * 2.51;
      m.box(x, 3.224, z, 0.77, 0.451, 0.205, c);
      m.box(x, 3.106, z, 0.65, 0.26, 0.205, c);
      m.box(x, 3.017, z, 0.416, 0.17, 0.202, c);
      m.box(x, 3.158, z + 0.116 * s, 0.628, 0.074, 0.064, i % 2 ? honey : 0xf4c07f);
    }
  }
  m.box(0, 4.89, 0.075, 5.51, 0.171, 0.31, back);
  for (const s of [-1, 1]) {
    m.box(s * 2.796, 4.86, 0.075, 0.218, 0.218, 0.396, gold);
    m.box(s * 2.62, 3.506, 0.075, 0.149, 1.361, 0.23, cedar);
    m.box(s * 2.625, 3.514, 0.075, 0.174, 0.185, 4.722, back);
    if (fine)
      for (const v of [-1, 1]) {
        m.line(2.634 * s, 3.574, 2.285 * v + 0.075, 2.634 * s, 4.73, 0.075, 0.156, oak);
      }
  }
  m.box(0, 3.66, 2.611, 1.59, 0.219, 0.59, steel);
  sign(m, cool);
  return m;
}

/** Line of dyed signal flags. The sag is part of the geometry. */
export function bunting(span: number, sag: number, n: number) {
  const m = new MicroModel(24);
  const y = (x: number) => -sag * (1 - ((2 * x) / span) ** 2);
  const step = span / n;
  const w = step * 0.67;
  const cloth = [vermilion, gold, cream, sea, vermilion, cream];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) * 0.5) * step;
    const z = 0.078 * Math.sin(i * 2.11);
    const color = cloth[i % cloth.length];
    for (let j = 0; j <= 7; j++) {
      m.box(
        x,
        y(x) - (j + 1) * w * 0.147,
        z * j * 0.36,
        w * (1 - j * 0.122),
        w * 0.161,
        0.104,
        j === 1 && i % 2 === 0 ? honey : color,
      );
    }
    for (const s of [-1, 1]) m.box(x + s * 0.3 * w, y(x) - 0.056, 0, 0.072, 0.185, 0.121, brass);
  }
  for (let j = 0; j < Math.ceil(span * 9); j++) {
    const x = -span * 0.5 + j / 9;
    m.box(x, y(x), 0, 0.16, 0.069, 0.083, rope);
  }
  return m;
}
