import { MicroModel } from './model';
import { steel, navy, teal, gold, brass } from './palette';

/** A two-metre harbour light. The origin is the middle of the cast foot. */
export function lantern(detailed = true) {
  const m = new MicroModel();
  if (!detailed) {
    // Keep the same footprint, cap, brass band and glow. The vents, bars
    // and fasteners are smaller than a pixel from across the harbour.
    m.box(0, 0, 0, 1, .16, 1, steel);
    m.box(0, .16, 0, .78, .39, .78, navy);
    m.box(0, .55, 0, .94, .16, .94, gold);
    m.box(0, .71, 0, .66, .72, .66, 0xffce57, .34);
    for(const s of [-1,1])for(const t of [-1,1])
      m.box(.36*s, .71, .36*t, .09, .72, .09, steel);
    m.box(0, 1.43, 0, 1.125, .19, 1.125, steel);
    m.box(0, 1.62, 0, .81, .14, .81, 0x2d6076);
    m.box(0, 1.76, 0, .55, .13, .55, 0x275870);
    m.box(0, 1.89, 0, .27, .14, .27, gold);
    return m;
  }
  // Cast feet, inset access door, stepped brass cheeks and recessed lamp.
  m.box(0, 0, 0, 1, 0.094, 1, steel);
  m.box(0, 0.094, 0, 0.906, 0.094, 0.906, navy);
  m.box(0, 0.187, 0, 0.75, 0.5, 0.75, steel);
  m.box(0, 0.25, 0, 0.78, 0.25, 0.78, navy);
  for (const s of [-1, 1]) {
    m.box(0, 0.281, 0.4 * s, 0.49, 0.187, 0.062, steel);
    for (let i = -2; i <= 2; i++) m.box(i * 0.094, 0.31, 0.44 * s, 0.032, 0.125, 0.045, teal);
    m.box(0.398 * s, 0.281, 0, 0.05, 0.188, 0.46, teal);
    for (let i = -2; i <= 2; i++) m.box(0.44 * s, 0.31, i * 0.094, 0.045, 0.125, 0.032, steel);
    m.box(0.459 * s, 0.312, -0.19, 0.035, 0.09375, 0.063, gold);
    for (const t of [-1, 1]) {
      m.box(0.37 * s, 0.15, 0.37 * t, 0.094, 0.44, 0.094, 0x26516a);
      m.box(0.37 * s, 0.27, 0.43 * t, 0.0625, 0.0625, 0.0625, gold);
      m.box(0.37 * s, 0.08, 0.37 * t, 0.16, 0.11, 0.16, brass);
    }
  }
  m.box(0, 0.53, 0, 0.875, 0.0625, 0.875, brass);
  m.box(0, 0.59375, 0, 0.94, 0.094, 0.94, gold);
  m.box(0, 0.688, 0, 0.78, 0.062, 0.78, steel);
  m.box(0, 0.75, 0, 0.59, 0.66, 0.59, 0xfa8421, 0.32);
  m.box(0, 0.8125, 0, 0.63, 0.5, 0.63, 0xffc041, 0.32);
  m.box(0, 0.91, 0, 0.675, 0.31, 0.675, 0xffdf71, 0.32);
  for (const s of [-1, 1])
    for (let i = -2; i <= 2; i++) {
      m.box(i * 0.1, 0.835, s * 0.343, 0.063, 0.45, 0.031, 0xffd64e, 0.32);
      m.box(s * 0.343, 0.835, i * 0.1, 0.031, 0.45, 0.063, 0xffd64e, 0.32);
      m.box(i * 0.1, 0.99, s * 0.349, 0.063, 0.134, 0.031, 0xfff7bc, 0.32);
      m.box(s * 0.349, 0.99, i * 0.1, 0.031, 0.134, 0.063, 0xfff7bc, 0.32);
    }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      m.box(0.359 * s, 0.75, 0.359 * t, 0.094, 0.72, 0.094, steel);
      m.box(0.375 * s, 0.75, 0.375 * t, 0.125, 0.094, 0.125, brass);
      m.box(0.375 * s, 1.31, 0.375 * t, 0.125, 0.093, 0.125, brass);
    }
    for (let i = 0; i < 2; i++) {
      m.box(0, 0.94 + i * 0.22, 0.38 * s, 0.78, 0.035, 0.0625, 0x79462b);
      m.box(0.38 * s, 0.94 + i * 0.22, 0, 0.0625, 0.035, 0.78, 0x79462b);
    }
  }
  m.box(0, 1.406, 0, 0.875, 0.0625, 0.875, brass);
  m.box(0, 1.469, 0, 1.0625, 0.09375, 1.0625, steel);
  m.box(0, 1.563, 0, 1.125, 0.063, 1.125, 0x2f6b7e);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      m.box(s * 0.484, 1.625, t * 0.484, 0.063, 0.063, 0.063, gold);
      m.box(s * 0.418, 1.28, t * 0.375, 0.0625, 0.0625, 0.063, gold);
      m.box(s * 0.375, 1.28, t * 0.418, 0.063, 0.0625, 0.0625, gold);
    }
  for (let j = 0; j < 4; j++)
    m.box(0, 1.625 + j * 0.0625, 0, 0.94 - 0.18 * j, 0.063, 0.94 - 0.18 * j, [0x2d6076, 0x275870, 0x316279, 0x285066][j]);
  m.box(0, 1.875, 0, 0.31, 0.06, 0.31, brass);
  m.box(0, 1.9375, 0, 0.25, 0.094, 0.25, gold);

  return m;
}
