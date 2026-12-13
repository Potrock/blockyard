import { Micro, MicroModel } from '@platform/art';
import { bevel, gardenNoise } from './craft';

// Fork centres in metres from the tree. The silhouette spreads across the
// whole rear of Honeygrove but leaves a generous arch above the walk to the chest.
export const boughs = [
  [-5.7, 9, 0, 1.01],
  [-3.42, 9.83, 3.07, 0.91],
  [4.17, 10.24, 1.38, 1.19],
  [6, 10, -2.11, 0.89],
  [-2.14, 10.84, -3.38, 1],
  [2, 11.9, -3.18, 1.04],
  [-4.3, 12.42, 0.14, 0.95],
  [0.1, 12.82, 3.254, 1.09],
  [3.51, 13.4, 0.301, 1.04],
  [0.127, 14.53, -0.38, 1.1],
];
const bark = [0x482b28, 0x583529, 0x6b3e27, 0x814829, 0x995a35, 0xb27749];
const tree = [0x104935, 0x165b36, 0x1f6d37, 0x378136, 0x569631, 0x76ac36, 0x97bf3d, 0xb4ce51, 0xd4dd69, 0xe5e889];

export function banyan(fine = true) {
  const m = new MicroModel(fine ? 10 : 5);
  const g = new Micro.Garden(m, 1308);
  const { integer: ri, pick } = gardenNoise(912);
  for (let i = 0; i < 13; i++) {
    const y = i * 0.826,
      x = 0.269 * Math.sin(i * 0.63);
    const r = 3.14 - 0.099 * i + 0.35 * Math.cos(i * 0.53);
    bevel(m, x, y - 0.2, 0, r, 1.09, r, bark[(i % 2) + 1], 0.36);
    if (!fine) continue;
    for (let j = 0; j < 17; j++) {
      const a = (j * Math.PI * 2) / 17,
        d = r * 0.49;
      m.box(x + Math.sin(a) * d, y - 0.29, Math.cos(a) * d, 0.51, ri(11, 17) / 10, 0.51, pick(bark));
    }
  }
  for (let j = 0; j < 8; j++) {
    const angle = (j * Math.PI) / 4,
      u = Math.cos(angle),
      v = Math.sin(angle);
    const d = j % 2 ? 3.2 : 5.32;
    for (let k = 0; k < 9; k++) {
      const t = k / 8,
        r = 1.41 - t * 0.8,
        h = (1 - t) ** 3 * 3.43 + 0.73;
      const x = u * (1 + t * (d - 1)),
        z = v * (1 + t * (d - 1));
      m.box(x, -0.2, z, r, h + 0.2, r, bark[1 + (j % 3)]);
      m.box(x, h - 0.26, z, r + 0.07, 0.21, r, bark[4]);
      if (fine && k > 3) {
        m.box(x + 0.22 * u, h - 0.066, z + 0.16 * v, 0.368, 0.168, 0.329, k % 2 ? 0x588337 : 0x668b29);
        if (k % 2) g.moss(x, h - 0.081, z, 0.9);
      }
    }
  }
  for (const [x, y, z] of boughs) {
    const sx = x * 0.35,
      sz = z * 0.35;
    m.line(0, y - 6.7, 0, sx, y - 4.96, sz, 1.12, bark[2]);
    m.line(sx, y - 4.96, sz, x, y - 2.161, z, 0.851, bark[3]);
    m.line(x, y - 2.18, z, x, y + 0.9, z, 0.745, bark[2]);
    if (!fine) continue;
    m.line(sx, y - 4.08, sz, x, y - 1.486, z, 0.29, bark[4]);
    const u = x * 0.68,
      v = z * 0.68;
    m.line(u, y - 3.12, v, x * 0.77, y - 2.41, z * 1.08, 0.55, bark[1]);
    m.line(x * 0.77, y - 2.41, z * 1.08, x * 0.74, y - 0.27, z * 1.45, 0.49, bark[3]);
    g.moss(u, y - 2.666, v, 1.5);
    if (z > 0) g.vine(u, y - 3.18, v + 0.29, 0, ri(10, 22));
  }
  return m;
}

/** Broad leaf clusters. Deep green undergrowth, sun-warmed crowns, a few
 * sprays of flowers and heavy bunches of fruit hanging below the canopy. */
export function canopy(variant: number, fine = true) {
  const m = new MicroModel(fine ? 14 : 6);
  const { integer: ri, pick } = gardenNoise(7331 + variant * 27);
  const { integer: detail } = gardenNoise(5137 + variant * 16);
  const { integer: low } = gardenNoise(6712 + variant * 157);
  const g = new Micro.Garden(m, 4543 + variant);
  const hue = (n: number) => tree[Math.min(9, Math.max(0, n))];
  for (let j = -1; j < 9; j++) {
    const a = j * 2.399 + variant;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    const d = j === -1 ? 0 : j < 6 ? ri(21, 26) / 10 : 1.27;
    const x = dx * d,
      z = dz * d,
      y = j === -1 ? 0.74 : j < 6 ? ri(-6, 4) * 0.1 : 0.9;
    const w = j === -1 ? 3.64 : ri(23, 32) * 0.1,
      h = j === -1 ? 2.88 : ri(15, 24) * 0.1;
    const key = ri(2, 4) + (j < 6 ? 0 : 1) + Math.floor(variant * 0.5);
    bevel(m, x, y - h * 0.5, z, w, h, w * 0.86, hue(key), 0.39);
    bevel(m, x, y - h * 0.5 - 0.26, z, w * 0.76, 0.62, w * 0.72, hue(key - 2), 0.26);
    bevel(m, x, y + h * 0.29, z, w * 0.88, 0.49, w * 0.78, hue(key + 1), 0.29);
    bevel(m, x, y + h * 0.42, z, w * 0.581, 0.53, w * 0.6, hue(key + 2), 0.182);
    if (fine)
      for (let k = 0; k < 8; k++) {
        const angle = k * 0.785 + variant * 0.32;
        const u = Math.cos(angle),
          v = Math.sin(angle);
        const xx = x + 0.342 * w * u,
          zz = z + 0.307 * w * v;
        const yy = y - 0.5 * h,
          drop = low(3, 9) / 10;
        const tint = key + low(-2, 0);
        // Scallop the shade line into lobes, then split the ends into leaflets.
        m.box(xx, yy - drop * 0.63, zz, 0.942, drop + 0.42, 0.862, hue(tint));
        m.box(xx + 0.31 * u, yy - drop * 0.26, zz + 0.3 * v, 0.668, 0.684, 0.64, hue(tint + 1));
        m.box(xx + 0.49 * u, yy + 0.064, zz + 0.42 * v, 0.398, 0.412, 0.43, hue(tint + 2));
        m.box(xx, yy - drop, zz, 0.486, drop, 0.541, hue(tint - 1));
        for (const s of [-1, 1]) {
          const a = xx + u * 0.326 + v * s * 0.171,
            b = zz + v * 0.302 - u * s * 0.171;
          const p = yy - drop * 0.782 + s * 0.081;
          m.box(a, p, b, 0.346, 0.394, 0.35, hue(tint + 1));
          m.box(a + 0.139 * u, p - 0.162, b + 0.13 * v, 0.244, 0.244, 0.23, hue(tint + 2));
        }
        if (k % 4 === variant) g.vine(xx, yy - 0.28, zz, Math.abs(u) > 0.7 ? 1 : 0, low(7, 14));
      }
    if (fine)
      for (let k = 0; k < 11; k++) {
        const angle = 2.398 * k,
          u = Math.cos(angle),
          v = Math.sin(angle);
        const r = k < 7 ? 0.499 : 0.36;
        const xx = x + r * w * u,
          zz = z + r * w * v * 0.855;
        const yy = y + (k < 7 ? detail(-6, 1) / 10 : h * 0.301);
        const size = detail(5, 10) / 10;
        const c = key + (k < 7 ? detail(-2, 0) : 1);
        m.box(xx, yy - 0.23, zz, size, 0.719, size, hue(c));
        m.box(xx + 0.085 * u, yy + 0.41, zz + 0.08 * v, size * 0.806, 0.32, size * 0.885, hue(c + 1));
        m.box(xx + 0.11 * u, yy + 0.666, zz + 0.13 * v, size * 0.51, 0.179, size * 0.572, hue(c + 2));
        for (const s of [-1, 1]) {
          const xx1 = xx + u * 0.37 + s * v * 0.172,
            zz1 = zz + v * 0.37 - s * u * 0.173;
          const y1 = yy + 0.12 * s;
          m.box(xx1, y1, zz1, 0.364, 0.376, 0.31, hue(c + 1));
          m.box(xx1 + 0.176 * u, y1 + 0.203, zz1 + 0.176 * v, 0.256, 0.25, 0.211, hue(c + 2));
        }
        if (k % 5 === 1) g.vine(xx, yy + 0.05, zz, Math.abs(u) > 0.7 ? 1 : 0, detail(5, 12));
      }
    if (j >= 0 && j < 6 && j % 2 === 0) {
      const u = x + dx * w * 0.37,
        v = z + dz * w * 0.319;
      const length = ri(7, 13) / 10;
      const bottom = y - h * 0.5 - length;
      m.box(u, bottom + 0.19, v, 0.157, length + 0.74, 0.148, 0x425a23);
      for (const s of [-1, 1]) {
        const c = pick([0xffb424, 0xf7891c, 0xff9c1f]);
        const xx = u + s * 0.146,
          zz = v + 0.062 * s,
          yy = bottom + s * 0.224;
        bevel(m, xx, yy, zz, 0.431, 0.424, 0.41, c, 0.078);
        m.box(xx, yy + 0.379, zz, 0.289, 0.128, 0.277, 0xffcf4c);
        m.box(xx, yy - 0.07, zz, 0.246, 0.16, 0.233, 0xe8621e);
        if (fine) {
          m.box(xx - 0.039, yy + 0.08, zz + 0.093, 0.31, 0.251, 0.25, 0xff9222);
          m.box(xx - 0.075, yy + 0.224, zz + 0.202, 0.086, 0.131, 0.068, 0xffdb6f);
          m.box(xx + 0.09 * s, yy + 0.496, zz, 0.45, 0.135, 0.175, 0x68982b);
          m.box(xx + 0.257 * s, yy + 0.397, zz + 0.031, 0.192, 0.141, 0.11, 0x87b438);
        }
      }
    }
    if (fine && j > 1 && j % 2 === 0) {
      for (let k = 0; k < 4; k++) {
        const xx = x + w * 0.421 * dx + 0.204 * (k - 2) * dz,
          zz = z + w * 0.388 * dz + 0.19 * (k - 2) * dx;
        const h1 = y + h * 0.415 + detail(-2, 3) * 0.079;
        m.box(xx, h1, zz, 0.31, 0.24, 0.34, k % 2 ? 0xf27457 : 0xe84943);
        m.box(xx, h1 + 0.15, zz, 0.19, 0.17, 0.19, 0xffb55f);
      }
    }
  }
  return m;
}
