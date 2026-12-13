import { MicroModel } from '../micro/model';
import { Garden } from '../micro/plants';
import { wood, oak, timber, bark, cream, brass, gardenNoise } from '../micro/palette';
import type { CoursePaint } from './paint';

function paperLamp(m: MicroModel, x: number, y: number, z: number, p: CoursePaint) {
  m.box(x, y - 0.46, z, 0.13, 0.46, 0.13, bark);
  m.box(x, y - 0.4, z, 0.28, 0.29, 0.28, p.gold, 0.6);
  m.box(x, y - 0.355, z, 0.34, 0.19, 0.34, cream, 0.95);
  for (const sign of [-1, 1]) {
    m.box(x + 0.13 * sign, y - 0.42, z, 0.033, 0.33, 0.35, brass);
    m.box(x, y - 0.35, z + 0.14 * sign, 0.33, 0.19, 0.033, 0xffdd78, 0.9);
  }
  m.box(x, y - 0.48, z, 0.22, 0.09, 0.22, p.paint);
  m.box(x, y - 0.15, z, 0.39, 0.1, 0.39, p.ink);
  m.box(x, y - 0.7, z, 0.063, 0.22, 0.063, p.bloom);
}

function cameo(m: MicroModel, p: CoursePaint, z: number, side: number) {
  const shape = ['.###.###.', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
  shape.forEach((line, j) =>
    [...line].forEach((c, i) => {
      if (c === '.') return;
      const x = (i - 4) * 0.125,
        y = 4.8 - 0.125 * j;
      m.box(x, y - 0.063, z, 0.25, 0.25, 0.1, p.gold, 0.24);
      m.box(x, y, z + 0.05 * side, 0.125, 0.125, 0.095, j === 1 && i === 2 ? cream : j > 4 ? 0xae1643 : p.bloom, 0.35);
    }),
  );
}

/** An arbour with a flared glazed tile roof over the two playable garden posts. */
export function heartGate(p: CoursePaint) {
  const m = new MicroModel(),
    garden = new Garden(m);
  for (const side of [-1, 1]) {
    const x = side * 2;
    m.box(x, 0, 0, 1.3, 0.25, 1.3, p.ink);
    m.box(x, 0.219, 0, 1.18, 0.55, 1.18, timber);
    m.box(x, 0.75, 0, 1.24, 0.1, 1.24, p.gold);
    m.box(x, 3.36, 0, 1.25, 0.28, 1.18, wood);
    m.box(x, 3.61, 0, 1.4, 0.25, 1.3, timber);
    for (const s of [-1, 1]) {
      m.box(x + 0.39 * s, 0.87, 0, 0.13, 2.5, 1.065, wood);
      m.box(x, 0.88, 0.525 * s, 0.31, 2.47, 0.065, 0xb55138);
      m.box(x, 1.04, 0.56 * s, 0.126, 2.23, 0.032, oak);
      m.box(x, 2.52, 0.75 * s, 0.18, 0.2, 0.66, p.hull);
      paperLamp(m, x, 2.56, 0.98 * s, p);
      m.line(x - s * 0.36, 3.02, 0.46 * s, x - s * 1.18, 3.95, 0.46 * s, 0.156, wood);
      m.box(x, 3.9, 0.57 * s, 1.54, 0.11, 0.28, p.gold);
    }
  }
  m.box(0, 3.97, 0, 6.34, 0.26, 1.39, p.hull);
  m.box(0, 4.23, 0, 6, 0.6, 1.19, wood);
  for (const s of [-1, 1]) {
    m.box(0, 4.38, 0.61 * s, 5.8, 0.28, 0.125, timber);
    for (let x = -2.5; x <= 2.5; x += 0.5) m.box(x, 4.42, 0.69 * s, 0.19, 0.18, 0.063, p.gold);
    m.box(0, 3.78, 0.77 * s, 1.63, 1.35, 0.2, p.ink);
    m.box(0, 3.88, 0.906 * s, 1.44, 1.16, 0.124, p.hull);
    cameo(m, p, 1.025 * s, s);
  }
  for (let i = 0; i < 6; ++i) {
    const depth = 2.9 - i * 0.48;
    const w = 6.44 - i * 0.28,
      y = 4.94 + i * 0.2;
    m.box(0, y - 0.125, 0, w, 0.33, depth, p.hull);
    m.box(0, y + 0.08, 0, w, 0.1, depth + 0.05, p.paint);
    for (let x = -Math.floor(w * 1.32); x <= w * 1.32; ++x)
      m.box(x * 0.36, y + 0.125, 0, 0.093, 0.16, depth + 0.094, x % 3 === 0 ? 0x2a6976 : p.hull);
    for (const s of [-1, 1]) m.box(w * 0.5 * s, y, 0, 0.125, 0.28, depth + 0.1, p.gold);
  }
  m.box(0, 6.16, 0, 5.76, 0.19, 0.27, p.gold);
  for (const sign of [-1, 1]) {
    const x = sign * 2.7;
    m.box(x, 6.36, 0, 0.22, 0.21, 0.2, cream);
    garden.moss(x, 5.13, 1.033, 0.9);
    garden.vine(x, 5.17, 1.56, 0, sign === 1 ? 15 : 21);
    garden.vine(x - sign * 0.38, 5.2, 1.56, 0, 8);
    garden.moss(-x * 0.7, 5.37, -0.82, 0.6);
    garden.vine(x, 5.17, -1.56, 0, 17, -1);
  }
  return m;
}

/** A garden border with wildflowers. Place along a wall at ground level. */
export function border(p: CoursePaint) {
  const m = new MicroModel();
  const garden = new Garden(m, 46);
  const { sample, pick } = gardenNoise(41);
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.315,
      z = sample() * 0.32;
    if (i % 3 === 0) garden.moss(x, 0, z, 0.64);
    else garden.tuft(x, 0, z, 0.97 + sample() * 0.56, true);
    if (i % 2) {
      const h = 0.24 + sample() * 0.38;
      const c = pick([p.bloom, 0xff8a6f, cream]);
      m.box(x, 0, z - 0.16, 0.065, h, 0.063, 0x478636);
      for (const s of [-1, 1]) {
        m.box(x + 0.093 * s, h, z - 0.16, 0.093, 0.093, 0.093, c);
        m.box(x, h, z - 0.16 + s * 0.093, 0.093, 0.093, 0.093, c);
      }
      m.box(x, h - 0.031, z - 0.16, 0.125, 0.19, 0.125, p.gold);
    }
  }
  return m;
}

/** Hanging lights between two pillars. Width 6m, origin at each attachment's height. */
export function garland(p: CoursePaint) {
  const m = new MicroModel();
  let prev = 0;
  for (let i = -24; i <= 24; i++) {
    const h = ((i / 24) ** 2 - 1) * 0.63;
    m.box(i * 0.125, h, 0, 0.125, 0.0625 + Math.abs(h - prev), 0.063, bark);
    if (i % 8 === 0 && Math.abs(i) < 21) paperLamp(m, i * 0.125, h, 0, p);
    if (Math.abs(i % 8) >= 3 && Math.abs(i % 8) <= 5) m.box(i * 0.125, h - 0.22, 0, 0.125, 0.25, 0.033, i % 4 === 0 ? p.gold : p.bloom);
    prev = h;
  }
  return m;
}

export function pavilion(p: CoursePaint) {
  const m = new MicroModel();
  m.box(0, 0, 0, 7.15, 0.45, 6, p.hull);
  m.box(0, 0.4, 0, 6.7, 4.6, 5.6, cream);
  for (const s of [-1, 1]) {
    for (const x of [-3.22, -1.2, 1.2, 3.22]) m.box(x, 0.45, 0, 0.24, 4.5, 5.84, timber);
    for (const x of [-2.2, 0, 2.2]) {
      m.box(x, 1.21, s * 2.81, 1.4, 2, 0.13, p.hull);
      m.box(x, 1.39, s * 2.9, 1.09, 1.625, 0.095, 0xffce66, 0.73);
      for (const y of [1.74, 2.52]) m.box(x, y, s * 2.99, 1.28, 0.13, 0.06, bark);
      m.box(x, 1.39, s * 2.99, 0.125, 1.65, 0.06, bark);
      m.box(x, 1.13, s * 2.96, 1.72, 0.15, 0.4, wood);
      m.box(x, 3.1, s * 2.99, 1.68, 0.27, 0.61, p.paint);
    }
    for (const y of [0.53, 3.55, 4.29]) m.box(0, y, 0, 6.95, 0.23, 5.94, wood);
    for (const x of [-3.22, 3.22]) paperLamp(m, x, 4.45, 3.46 * s, p);
  }
  for (let i = 0; i < 11; i++) {
    const d = 7.25 - i * 0.66,
      y = 4.64 + i * 0.27;
    m.box(0, y, 0, 8.46, 0.35, d, p.hull);
    m.box(0, y + 0.21, 0, 8.51, 0.1, d, p.paint);
    for (const x of [-4, 4]) m.box(x, y, 0, 0.24, 0.42, d + 0.2, p.ink);
  }
  m.box(0, 7.54, 0, 8.52, 0.27, 0.46, p.gold);
  m.box(2.47, 5.55, 0.95, 0.89, 2.36, 0.87, timber);
  m.box(2.47, 7.78, 0.95, 1.14, 0.44, 1.12, oak);
  return m;
}
