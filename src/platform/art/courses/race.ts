import { MicroModel } from '../micro/model';
import { gardenNoise } from '../micro/palette';
import type { CoursePaint } from './paint';

function checker(m: MicroModel, x: number, y: number, z: number, n: number, k: number, p: CoursePaint, cell = 0.25) {
  for (let i = 0; i < n; i++)
    for (let j = 0; j < k; j++) m.box(x + cell * (i - (n - 1) * 0.5), y + cell * j, z, cell, cell, 0.063, (i + j) % 2 ? p.light : p.ink);
}

/** Race gantry with a deep sun visor, direction lights and braced feet. */
export function gantry(p: CoursePaint, finish = false, narrow = false) {
  const m = new MicroModel(),
    half = narrow ? 2 : 3;
  for (const s of [-1, 1]) {
    const x = s * half;
    m.box(x, 0, 0, 1.0625, 4.13, 1.0625, p.ink);
    m.box(x, 0, 0, 1.35, 0.27, 1.44, p.ink);
    m.box(x, 0.25, 0, 1.26, 0.67, 1.28, p.paint);
    m.box(x, 0.92, 0, 1.19, 0.13, 1.2, p.light);
    m.box(x, 1.05, 0, 1.096, 2.95, 1.1, p.hull);
    for (const f of [-1, 1]) {
      m.box(x + 0.42 * f, 1.18, 0, 0.16, 2.86, 1.18, p.paint);
      m.box(x, 1.18, 0.56 * f, 0.38, 2.84, 0.063, p.ink);
      for (let i = 0; i < 5; i++) m.box(x, 1.35 + i * 0.53, 0.61 * f, 0.23, 0.36, 0.063, i === 0 || i === 4 ? p.light : p.edge, 0.84);
      m.line(x - s * 0.5, 3.09, 0.46 * f, x - s * 1.3, 3.94, 0.46 * f, 0.24, p.gold);
      m.box(x, 3.95, 0.63 * f, 1.36, 0.63, 0.27, p.ink);
      for (let i = -1; i <= 1; i++) m.box(x + i * 0.32, 4.12, 0.79 * f, 0.21, 0.26, 0.094, i === 0 ? p.edge : p.light, 0.93);
    }
    m.box(x, 3.83, 0, 1.32, 0.75, 1.28, p.paint);
    m.box(x, 4.53, 0, 1.49, 0.19, 1.43, p.hull);
    m.box(x, 4.69, 0, 1.33, 0.17, 1.2, p.gold);
    m.box(x, 4.81, 0, 1.12, 0.33, 1.1, p.hull);
    if (finish) {
      m.box(x, 5.07, 0, 0.13, 2.28, 0.13, p.light);
      checker(m, x + s * 0.81, 6.26, 0, 6, 4, p);
      m.box(x, 7.29, 0, 0.24, 0.24, 0.24, p.gold);
    }
  }
  m.box(0, 3.89, 0, half * 2, 0.93, 1, p.hull);
  m.box(0, 3.85, 0, half * 2, 0.16, 1.16, p.gold);
  m.box(0, 4.79, 0, half * 2, 0.16, 1.21, p.paint);
  for (const side of [-1, 1]) {
    if (finish) checker(m, 0, 4.04, 0.52 * side, (half * 2 - 1) * 4, 3, p);
    else {
      m.box(0, 4.12, 0.52 * side, half * 2 - 1, 0.53, 0.15, p.paint);
      for (const s of [-1, 1]) {
        for (let j = 0; j < (narrow ? 2 : 4); j++)
          for (let k = -2; k <= 2; k++)
            m.box((0.61 + j * 0.44 + Math.abs(k) * 0.063) * s, 4.32 + k * 0.095, 0.625 * side, 0.15, 0.125, 0.064, p.light, 0.22);
      }
    }
  }
  if (!finish) {
    m.box(0, 3.72, 0, 0.94, 1.33, 1.35, p.ink);
    for (let i = -3; i <= 3; i++) {
      const w = (4 - Math.abs(i)) * 0.16;
      m.box(0, 4.28 + i * 0.127, 0, w, 0.13, 1.48, p.edge, 0.83);
    }
  }
  return m;
}

/** A circuit banner. The stripes are woven into the stepped, wind-blown cloth. */
export function flag(p: CoursePaint) {
  const m = new MicroModel();
  m.box(0, 0, 0, 0.69, 0.32, 0.68, p.ink);
  m.box(0, 0.26, 0, 0.32, 0.57, 0.31, p.gold);
  m.box(0, 0.48, 0, 0.146, 4.78, 0.146, p.hull);
  m.box(0, 5.15, 0, 0.22, 0.25, 0.22, p.light, 0.43);
  for (let i = 0; i < 12; i++) {
    const x = (i + 1) * 0.144,
      z = Math.sin(i * 0.47) * 0.18,
      dy = Math.sin(i * 0.57) * 0.11;
    const h = 1.08 - i * 0.061;
    m.box(x, 4 + dy, z, 0.188, h, 0.119, p.paint);
    m.box(x, 4.02 + dy, z, 0.188, 0.14, 0.14, i % 3 === 0 ? p.gold : p.light);
    if (i < 8) m.box(x, 4.24 + dy, z, 0.188, 0.13, 0.14, i % 2 ? p.ink : p.light);
  }
  return m;
}

export function floodlights(p: CoursePaint) {
  const m = new MicroModel();
  m.box(0, 0, 0, 0.81, 0.56, 0.73, p.hull);
  m.box(0, 0.42, 0, 0.52, 4.49, 0.45, p.ink);
  for (let i = 0; i < 8; i++) m.box(0, 0.66 + i * 0.52, 0, 0.63, 0.1, 0.51, i === 0 ? p.edge : p.hull);
  m.box(0, 4.92, 0, 3.04, 1.5, 0.57, p.hull);
  m.box(0, 6.31, 0, 3.25, 0.22, 0.77, p.paint);
  for (let y = 0; y < 2; y++)
    for (let i = -2; i <= 2; i++) {
      m.box(i * 0.55, 5.1 + y * 0.61, 0.35, 0.55, 0.56, 0.16, p.ink);
      m.box(i * 0.55, 5.16 + y * 0.61, 0.44, 0.39, 0.41, 0.14, p.light, 0.9);
    }
  return m;
}

/** Tiered spectator stand and a shaded pit under the bleachers. */
export function tribune(p: CoursePaint) {
  const m = new MicroModel(),
    { pick, sample } = gardenNoise(53);
  m.box(0, 0, 0, 9.73, 2, 4.4, p.hull);
  for (let i = 0; i < 6; i++) {
    const z = 1.82 - i * 0.68,
      y = 1.84 + i * 0.49;
    m.box(0, 1.87, z, 9.63, 0.24 + i * 0.49, 0.7, p.ink);
    m.box(0, y, z, 9.64, 0.24, 0.75, p.light);
    for (let j = -7; j <= 7; j++) {
      if (j === 0 || j === -5 || j === 5) continue;
      m.box(j * 0.61, y + 0.18, z - 0.08, 0.5, 0.38, 0.35, p.paint);
      if (sample() < 0.23) continue;
      const c = pick([p.gold, p.paint, p.hull, p.light, 0xed507e, 0x2abdc1, 0x147253]);
      m.box(j * 0.61, y + 0.26, z, 0.43, 0.48, 0.41, c);
      m.box(j * 0.61, y + 0.69, z, 0.34, 0.33, 0.34, pick([0x924829, 0xffc499, 0xac572f, 0xd99057]));
      m.box(j * 0.61, y + 0.96, z + 0.063, 0.44, 0.136, 0.51, c);
    }
  }
  for (const x of [-4.62, 0, 4.62]) {
    m.box(x, 0, -2, 0.36, 6.35, 0.32, p.ink);
    m.line(x, 4.95, -2, x, 6.24, -0.65, 0.21, p.gold);
    m.box(x, 6.24, 0, 0.26, 0.26, 5.2, p.ink);
  }
  m.box(0, 6.51, 0, 9.95, 0.19, 5.21, p.hull);
  for (let i = -7; i <= 7; i++) {
    m.box(i * 0.65, 6.65, 0, 0.65, 0.17, 5.28, Math.abs(i) % 4 === 3 ? p.light : p.paint);
    m.box(i * 0.65, 6.15, 2.6, 0.65, 0.48, 0.19, Math.abs(i) % 4 === 3 ? p.light : p.paint);
  }
  checker(m, 0, 1.02, 2.26, 38, 3, p);
  return m;
}

export function crashBarrier(p: CoursePaint) {
  const m = new MicroModel();
  m.box(0, 0, 0, 5.92, 1.08, 1.08, p.ink);
  for (let i = 0; i < 6; i++) {
    const x = i - 2.5;
    m.box(x, 0.2, 0, 0.97, 0.84, 1.19, i % 2 ? p.paint : p.light);
    m.box(x, 1, 0, 1, 0.13, 1.14, p.hull);
    m.box(x, 0.31, 0.61, 0.71, 0.14, 0.055, p.ink);
  }
  return m;
}
