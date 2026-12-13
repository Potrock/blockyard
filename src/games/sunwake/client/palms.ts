import { Micro, MicroModel } from '@platform/art';

const wood = [0x59352a, 0x73402b, 0x915133, 0xac673c, 0xc68346, 0xe6a65b];
const leaf = [0x10453f, 0x0b5744, 0x116947, 0x157d48, 0x2a9044, 0x45a63e, 0x67b538, 0x8aca3b, 0xacd84a, 0xc9e664, 0xe2ee86, 0xf0f398];

// The centreline runs through the two elbows of the original solid palm. Each
// section has a slightly raised collar where last year's frond fell away.
export function bole(height: number, fine = true) {
  const m = new MicroModel(fine ? 16 : 8);
  const { pick, integer: ri } = Micro.colors.gardenNoise(3317 + height);
  const n = Math.round(height * (fine ? 2.75 : 1.5));
  const rise = height / n;
  for (let i = 0; i < n; ++i) {
    const y = i * rise,
      t = (i + 0.5) / n;
    const x = Math.min(2, Math.max(0, ((y + rise * 0.5 - 1.1) / (height - 2.3)) * 2.35 + 0.13 * Math.sin(t * 9)));
    const r = 0.8 - 0.25 * t + 0.27 * Math.exp(-y * 1.3) + 0.14 * Math.max(0, t * 7 - 6);
    const c = wood[i % 3 ? 3 : 2];
    m.box(x, y - 0.125, 0, r, rise + 0.19, r * 0.78, c);
    m.box(x, y - 0.125, 0, r * 0.75, rise + 0.19, r, wood[3]);
    m.box(x, y + rise * 0.51, 0, r + 0.12, fine ? 0.146 : 0.188, r * 0.9, wood[2]);
    m.box(x, y + rise * 0.51, 0, r * 0.8, fine ? 0.146 : 0.188, r + 0.12, wood[1]);
    if (!fine) continue;
    m.box(x, y + rise * 0.79, 0, r + 0.06, 0.074, r, wood[4]);
    for (const s of [-1, 1]) {
      const c = ri(-2, 2) / 16;
      m.box(x + s * r * 0.49, y, c, 0.09, rise * 0.56, ri(2, 4) / 16, pick(wood.slice(2, 5)));
      m.box(x + c, y, s * r * 0.49, ri(1, 3) / 16, rise * 0.38, 0.09, pick(wood.slice(2, 5)));
    }
  }
  for (let j = 0; j < 7; j++) {
    const a = j * 2.4,
      u = Math.cos(a),
      v = Math.sin(a);
    for (let k = 0; k < (fine ? 4 : 2); ++k) {
      const w = 0.37 - 0.055 * k,
        r = 0.37 + k * 0.205;
      m.box(u * r, -0.22, v * r, w, 0.22 + [0.76, 0.52, 0.26, 0.13][k], w, wood[2 + (j % 2)]);
      if (fine) m.box(u * r, [0.64, 0.4, 0.14, 0.04][k], v * r, w - 0.06, 0.095, w - 0.06, wood[4]);
    }
  }
  return m;
}

/** Long mature leaves bow over the outside. Two shorter sets grow up through
 * their gaps. Each pinna folds down from a pale rib and splits at the tip. */
export function palm(seed: number, fine = true) {
  const m = new MicroModel(fine ? 12 : 8);
  const { sample, integer: ri } = Micro.colors.gardenNoise(seed * 133 + 300);
  const { integer: extra } = Micro.colors.gardenNoise(seed + 642);
  for (let k = 0; k < 16; ++k) {
    const tier = k < 7 ? 0 : k < 13 ? 1 : 2;
    const angle = 2 * Math.PI * (k / [7, 6, 3][tier] + [0, 0.096, 0.18][tier]) + sample() * 0.24;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const reach = [4.97, 4.37, 2.91][tier] + (sample() - 0.5) * 0.96;
    const rise = [3.35, 5.03, 5.25][tier] + sample() * 1.05;
    const fall = rise + [2.12, 0.02, -1.95][tier] + (sample() - 0.5) * 1.15;
    const sweep = (sample() - 0.5) * 1.66;
    const light = [1, 3, 5][tier] + ri(0, 1);
    const width = [0.83, 0.74, 0.5][tier] + 0.1 * sample();
    const n = Math.round(reach * (fine ? 2.88 : 1.97));
    const up = (t: number) => rise * t - fall * t * t + 0.18 * tier;
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const x = dx * t * reach - dz * t * t * sweep,
        z = dz * t * reach + dx * t * t * sweep,
        y = up(t);
      const spread = width * Math.pow(Math.sin(0.04 + t * 3.05), 0.66);
      const h = 0.15 + Math.abs(up(t) - up(t - 1 / n));
      const tone = light + Math.round(2.45 * t);
      const w = reach / n + (fine ? 0.07 : 0.095);
      const tip = j === n;
      const tail = t > 0.72;
      const span = tail ? 0.3 : 0.42;
      if (!fine) {
        // Follow the same drooping spine. Taper the last segments so the
        // skyline reads as individual fronds even on the smaller canvas.
        const rib = tip ? 0.25 : tail ? 0.39 : w;
        const length = tip ? h * 0.56 : h;
        m.box(x, y - length * 0.52, z, rib, length + 0.1, rib, leaf[tone + 1]);
        if (j > 0 && !tip)
          for (const s of [-1, 1]) {
            const side = tail ? 0.36 : 0.49;
            const offset = spread * 0.58;
            m.box(
              x - s * dz * offset + 0.1 * dx,
              y - 0.24 - h * 0.48,
              z + s * dx * offset + 0.1 * dz,
              side,
              0.23 + h * 0.57,
              side,
              leaf[tone + ((j + k + s + 1) % 3)],
            );
          }
        continue;
      }
      if (tail) {
        const v = up(t - 1 / n),
          len = (v - y) * 0.5;
        const u = (dx * reach) / n - (dz * (2 * t - 1 / n) * sweep) / n;
        const a = (dz * reach) / n + (dx * (2 * t - 1 / n) * sweep) / n;
        m.box(x - 0.65 * u, y + len - 0.08, z - 0.65 * a, 0.34, len + 0.18, 0.34, leaf[tone]);
        m.box(x - 0.23 * u, y - 0.09, z - 0.23 * a, 0.33, len + 0.15, 0.33, leaf[tone + 1]);
        if (tip) {
          m.box(x, y - 0.26, z, 0.24, 0.36, 0.24, leaf[tone + 2]);
          m.box(x + 0.14 * dx, y - 0.4, z + 0.14 * dz, 0.17, 0.25, 0.17, leaf[tone + 3]);
        }
      } else m.box(x, y - h * 0.5, z, w, h + 0.1, w, leaf[tone]);
      // Tilt feather pairs forward along the spine, then down under their own weight.
      if (j && j < n)
        for (const s of [-1, 1]) {
          const d = spread * extra(80, 114) * 0.01;
          const r = d * 0.43,
            f = 0.08 + 0.14 * t,
            side = tone + extra(-1, 1);
          const u = x - s * r * dz + f * dx,
            v = z + s * r * dx + f * dz;
          m.box(u, y - 0.25, v, span, 0.34, span, leaf[side + 1]);
          const a = u - s * 0.34 * d * dz + 0.095 * dx,
            b = v + s * 0.34 * d * dx + 0.095 * dz;
          m.box(a, y - 0.36, b, 0.34, 0.25, 0.34, leaf[side + 2]);
          if (j % 4 !== 2 && d > 0.29) {
            const tip = extra(2, 4) / 12;
            m.box(a - s * 0.16 * dz + 0.13 * dx, y - 0.29 - tip, b + s * 0.16 * dx + 0.13 * dz, 0.22, tip + 0.058, 0.22, leaf[side + 1]);
          }
        }
      m.box(x, y + 0.037, z, 0.2, 0.14 + h * 0.26, 0.2, leaf[tone + 2]);
      if (!tail) m.box(x, y - h * 0.55 - 0.073, z, 0.19, 0.18, 0.19, leaf[Math.max(0, tone - 1)]);
    }
  }
  m.box(0, -0.67, 0, 1.02, 1.18, 1, leaf[0]);
  for (let j = 0; j < 9; j++) {
    const u = Math.cos(2.4 * j),
      v = Math.sin(2.4 * j);
    m.box(0.42 * u, -0.57, 0.42 * v, 0.56, 0.88, 0.56, leaf[1 + (j % 3)]);
    if (j === 1 || j === 4 || j === 6) continue;
    const x = 0.62 * u,
      z = 0.62 * v,
      y = -0.89 - 0.23 * (j % 3);
    m.box(x, y, z, 0.46, 0.64, 0.47, j % 2 ? 0xbc6322 : 0xac501e);
    m.box(x, y + 0.1, z, 0.56, 0.39, 0.56, j % 2 ? 0xea8a29 : 0xffa337);
    if (fine) {
      m.box(x + 0.1 * u, y + 0.33, z + 0.1 * v, 0.43, 0.16, 0.44, 0xffc44a);
      m.box(x, y - 0.06, z, 0.24, 0.13, 0.25, 0x86401f);
    }
  }
  return m;
}
