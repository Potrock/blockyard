import { MicroModel } from '../micro/model';
import { timber, oak, wood, gold, cream, red, steel, teal, brass, navy } from '../micro/palette';

export function bridgeRail() {
  const m = new MicroModel(16);
  for (const s of [-1, 1]) {
    m.box(s * 1.94, -0.72, 0, 0.34, 2.12, 0.38, timber);
    m.box(s * 1.94, 0.88, 0, 0.36, 0.15, 0.41, brass);
    m.box(s * 1.94, 1.19, 0, 0.41, 0.18, 0.43, navy);
    m.box(s * 1.94, 1.37, 0, 0.32, 0.12, 0.34, gold);
  }
  m.box(0, -0.5, 0, 4, 0.49, 0.52, timber);
  m.box(0, -0.22, 0.015, 4, 0.09, 0.55, wood);
  m.box(0, 0.88, 0, 4, 0.18, 0.19, teal);
  m.box(0, 1.06, 0, 4, 0.08, 0.24, oak);
  for (let i = -3; i <= 3; i++) {
    m.box(i * 0.52, 0, 0, 0.11, 0.93, 0.13, wood);
    m.box(i * 0.52, 0.58, 0, 0.17, 0.12, 0.18, i % 2 ? cream : gold);
  }
  for (const s of [-1, 1]) m.line(s * 1.8, -0.46, 0, s * 0.3, -1.66, 0, 0.21, timber);
  return m;
}

/** A deep awning, tied curtains and a sign above the door of the walkable cabin. */
export function porch() {
  const m = new MicroModel(16);
  for (const s of [-1, 1]) {
    m.box(1.05 * s, 0, 0.5, 0.22, 2.92, 0.24, timber);
    m.box(1.05 * s, 0.18, 0.5, 0.34, 0.2, 0.31, oak);
    m.box(1.05 * s, 1.95, 0.5, 0.27, 0.18, 0.29, brass);
    m.line(1.05 * s, 1.85, 0.5, 1.05 * s, 2.75, 1.44, 0.13, wood);
    for (let i = 0; i < 5; i++) m.box(s * (1.71 + i * 0.14), 0.93, 0.57, 0.16, 0.56 + (i % 3) * 0.11, 0.14, i % 2 ? 0x55ac5e : 0x3a8945);
    m.box(2 * s, 0.69, 0.58, 1.43, 0.3, 0.4, timber);
    m.box(2 * s, 0.91, 0.58, 1.47, 0.08, 0.48, oak);
    m.box(2 * s, 1.24, 0.59, 0.16, 0.19, 0.19, 0xff6685);
    m.box(2 * s + 0.36, 1.34, 0.59, 0.17, 0.17, 0.18, 0xffb52a);
  }
  for (let x = -6; x <= 6; x++) {
    const color = x % 2 ? cream : teal;
    for (let i = 0; i < 6; i++) m.box(0.25 * x, 2.94 - 0.08 * i, 0.17 + i * 0.23, 0.25, 0.17, 0.33, color);
    m.box(0.25 * x, 2.31, 1.41, 0.25, 0.19, 0.14, color);
    m.box(0.25 * x, 2.26, 1.41, 0.14, 0.15, 0.13, color);
  }
  m.box(0, 3.08, 0.42, 1.56, 0.87, 0.17, navy);
  m.box(0, 3.12, 0.52, 1.46, 0.77, 0.07, brass);
  m.box(0, 3.19, 0.59, 1.32, 0.64, 0.07, teal);
  for (let i = -3; i <= 3; i++) m.box(i * 0.12, 3.34 + Math.abs(i) * 0.05, 0.65, 0.13, 0.4 - Math.abs(i) * 0.1, 0.08, gold, 0.24);
  return m;
}

export function lighthouse() {
  const m = new MicroModel(16);
  for (let k = 0; k < 42; k++) {
    const y = 0.25 * k;
    const w = 4.5 - k * 0.052;
    const ring = k === 4 || k === 24 || k === 38;
    const color = k < 4 ? navy : ring ? gold : k < 11 || (k >= 16 && k < 23) || (k >= 30 && k < 37) ? cream : red;
    const size = w + (ring ? 0.36 : 0);
    m.box(0, y, 0, size, 0.26, size * 0.71, color);
    m.box(0, y, 0, size * 0.71, 0.26, size, color);
    m.box(0, y, 0, size * 0.88, 0.26, size * 0.88, color);
    if (k === 14 || k === 28)
      for (const s of [-1, 1]) {
        m.box(0, y - 0.18, s * w * 0.502, 0.47, 0.72, 0.15, steel);
        m.box(0, y - 0.1, s * w * 0.518, 0.32, 0.54, 0.13, 0xffe79c, 0.87);
      }
  }
  m.box(0, 0, 2.12, 1.49, 2.59, 0.44, teal);
  m.box(0, 0, 2.4, 0.91, 2.21, 0.2, wood);
  m.box(0.26, 1.14, 2.51, 0.12, 0.12, 0.14, gold);
  m.box(0, 10.26, 0, 3.63, 0.42, 3.63, navy);
  m.box(0, 10.63, 0, 3.84, 0.17, 3.84, gold);
  for (const s of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      m.box(s * 1.81, 10.78, i * 0.59, 0.08, 0.85, 0.08, steel);
      m.box(i * 0.59, 10.78, s * 1.81, 0.08, 0.85, 0.08, steel);
    }
    m.box(s * 1.81, 11.57, 0, 0.12, 0.12, 3.73, navy);
    m.box(0, 11.57, s * 1.81, 3.73, 0.12, 0.12, navy);
    for (const t of [-1, 1]) m.box(s * 0.94, 10.78, t * 0.94, 0.16, 1.86, 0.16, teal);
  }
  m.box(0, 10.81, 0, 1.46, 1.73, 1.46, 0xffbf49, 0.98);
  m.box(0, 11.24, 0, 1.54, 0.92, 1.54, 0xfff7cd, 1);
  m.box(0, 12.48, 0, 2.93, 0.23, 2.93, steel);
  for (let i = 0; i < 7; i++) m.box(0, 12.71 + 0.17 * i, 0, 2.75 - 0.37 * i, 0.18, 2.75 - 0.37 * i, i < 2 ? 0xa73f2d : red);
  m.box(0, 13.88, 0, 0.24, 0.66, 0.24, navy);
  m.box(0, 14.5, 0, 0.34, 0.34, 0.34, gold);
  return m;
}
