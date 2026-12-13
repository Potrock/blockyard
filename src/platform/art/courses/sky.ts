import { MicroModel } from '../micro/model';
import { Garden } from '../micro/plants';
import { gardenNoise } from '../micro/palette';
import type { CoursePaint } from './paint';

function ring(m: MicroModel, y: number, radius: number, thickness: number, color: number, glow = 0) {
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const x = Math.cos(a) * radius,
      z = Math.sin(a) * radius;
    const length = 0.3 * radius;
    m.box(x, y, z, Math.abs(Math.sin(a)) * length + thickness, thickness, Math.abs(Math.cos(a)) * length + thickness, color, glow);
  }
}

/** Each ledge has a lightpiped rim, a brass corner, and a suspended keel. */
export function step(p: CoursePaint, large = false) {
  const m = new MicroModel();
  const r = large ? 2.5 : 1.5;
  m.box(0, -1.7, 0, r * 2 + 0.16, 0.78, r * 2 + 0.16, p.hull);
  m.box(0, -1.02, 0, r * 2 + 0.25, 0.19, r * 2 + 0.25, p.gold);
  m.box(0, -0.84, 0, r * 2 + 0.095, 0.61, r * 2 + 0.095, p.ink);
  m.box(0, -0.59, 0, r * 2 + 0.155, 0.188, r * 2 + 0.155, p.edge, 0.46);
  m.box(0, -0.25, 0, r * 2 + 0.188, 0.188, r * 2 + 0.188, p.hull);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      m.box(a * (r - 0.19), -2.13, b * (r - 0.19), 0.69, 2.16, 0.69, p.paint);
      m.box(a * (r - 0.19), -0.78, b * (r - 0.19), 0.78, 0.59, 0.79, p.gold);
      m.box(a * (r - 0.19), -0.66, b * (r - 0.19), 0.875, 0.34, 0.875, p.gold, 0.42);
      m.box(a * (r - 0.19), -2.27, b * (r - 0.19), 0.44, 0.24, 0.44, p.gold);
    }
  m.box(0, -2.3, 0, r * 1.5, 0.3, r * 1.5, p.ink);
  m.box(0, -2.5, 0, r * 1.3, 0.19, r * 1.3, p.gold);
  m.box(0, -2.85, 0, r * 0.9, 0.35, r * 0.9, p.paint);
  m.box(0, -3, 0, r * 0.75, 0.18, r * 0.75, p.edge, 0.87);
  for (let i = 0; i < 4; i++) m.box(0, -3.2 - i * 0.22, 0, 1 - i * 0.22, 0.25, 1 - i * 0.22, p.hull);
  return m;
}

export function spire(p: CoursePaint) {
  const m = new MicroModel();
  for (let k = 0; k < 2; k++) {
    const base = k * 3.94;
    m.box(0, base, 0, 4.75, 0.47, 4.75, p.ink);
    m.box(0, base + 0.325, 0, 4.26, 0.37, 4.26, p.gold);
    m.box(0, base + 0.5, 0, 3.88, 3.52, 3.88, p.hull);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) m.box(s * 1.89, base + 0.7, t * 1.89, 0.47, 3.3, 0.47, p.ink);
      for (const x of [-1, 0, 1]) {
        const hue = x === 0 ? p.edge : p.gold;
        m.box(x, base + 1.3, 0, 0.54, 1.8, 4, hue, 0.32);
        m.box(0, base + 1.3, x, 4, 1.8, 0.54, hue, 0.32);
        m.box(x, base + 2.8, 0, 0.24, 0.64, 4, hue, 0.32);
        m.box(0, base + 2.8, x, 4, 0.64, 0.24, hue, 0.32);
      }
      m.box(0, base + 2.24, s * 2.03, 3.6, 0.125, 0.125, p.ink);
      m.box(s * 2.03, base + 2.24, 0, 0.125, 0.125, 3.6, p.ink);
    }
  }
  for (let i = 0; i < 9; ++i) {
    const w = 6.25 - i * 0.67;
    m.box(0, 7.79 + i * 0.525, 0, w, 0.55, w, i % 2 === 0 ? p.hull : p.paint);
    m.box(0, 7.79 + i * 0.525, 0, w + 0.14, 0.125, w + 0.14, i === 0 ? p.gold : p.ink);
  }
  m.box(0, 12.33, 0, 0.21, 1.53, 0.21, p.gold);
  ring(m, 8.3, 3.9, 0.15, p.gold);
  ring(m, 8.84, 3.51, 0.12, p.edge, 0.74);
  for (let i = 0; i < 5; i++) {
    const s = 0.24 + Math.min(i, 4 - i) * 0.26;
    m.box(0, 13.68 + i * 0.25, 0, s, 0.25, s, p.edge, 0.57);
  }
  return m;
}

/** Compact rocky outcrop. The origin sits level with the top of its table. */
export function outcrop(p: CoursePaint, land: 'sun' | 'sky' | 'wood') {
  const m = new MicroModel(8),
    { sample, integer, pick } = gardenNoise(625);
  const strata =
    land === 'sun'
      ? [0x682e37, 0x994338, 0xbe5635, 0xe57638, 0xffaa58]
      : land === 'sky'
        ? [0x171934, 0x292148, 0x3e3068, 0x55458b, 0x836aac]
        : [0x382532, 0x683e39, 0x966351, 0xbc845b, 0xc69368];
  for (let i = -3; i <= 3; i++) {
    const d = 7.2 - Math.abs(i) * 0.84;
    const lo = 7.5 - Math.abs(i) * 1.3 - sample();
    for (let j = 0; j < 7; j++) {
      const y = -lo + (j * lo) / 7;
      const width = 0.54 + j * 0.09;
      m.box(i * 0.88, y, 0, width, lo / 7 + 0.125, d * (0.4 + j * 0.1), strata[Math.min(4, Math.floor(j * 0.61))]);
    }
    m.box(i * 0.902, -0.74, 0, 1.06, 0.75, d + 0.33, land === 'wood' ? p.field : strata[4]);
    for (const sign of [-1, 1]) {
      const z = (d * 0.45 + sample() * 0.5) * sign;
      const h = integer(2, 5);
      m.box(i, -h - 0.5, z, 0.83, h, 0.76, pick(strata));
      m.box(i, -1.64, z, 0.89, 0.46, 0.84, strata[3]);
    }
  }
  if (land === 'wood') {
    const garden = new Garden(m);
    for (const x of [-2.2, 1.2, 1.8]) garden.vine(x, 0, 3.36, 0, 12);
  }
  return m;
}

export function crystals(p: CoursePaint) {
  const m = new MicroModel();
  for (const [x, h, z] of [
    [-1, 1.7, 0.2],
    [0.3, 3.8, -0.56],
    [0.7, 1.25, 0.6],
  ]) {
    for (let i = 0; i < 9; i++) {
      const w = (1.5 - Math.abs(i - 4) * 0.29) * h * 0.23;
      m.box(x, (i * h) / 9, z, w, h / 9 + 0.06, w, i === 6 ? p.light : i < 4 ? p.paint : p.edge, 0.25);
      m.box(x + w * 0.37, (i * h) / 9, z, w * 0.33, h / 9 + 0.06, w + 0.04, p.hull, 0.25);
    }
    m.box(x, -0.43, z, 0.8, 0.74, 0.8, p.ink);
    m.box(x, 0.18, z, 0.68, 0.21, 0.68, p.gold);
  }
  return m;
}

/** A cloud bank made of a few long steps, kept below the playable section. */
export { cloud } from '../micro/sky';
