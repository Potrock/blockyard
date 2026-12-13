import { MicroModel } from '@platform/art';
import { plan } from '../shared';
import {
  brass,
  cedar,
  cream,
  face,
  gardenNoise,
  gold,
  honey,
  mahogany,
  navy,
  oak,
  teal,
  timber,
  vermilion,
  white,
  wood,
} from './craft';

/** The chart follows the same bearings as the navigator's own map. */
function chart(m: MicroModel) {
  const f = face(m, 0, 0, -5.49);
  const x = -0.47,
    y = 1.877;
  f(x, y - 0.796, 0, 1.974, 1.596, 0.1, mahogany);
  f(x, y - 0.723, 0.037, 1.826, 1.454, 0.103, gold);
  f(x, y - 0.683, 0.076, 1.738, 1.37, 0.094, cream);
  f(x, y - 0.621, 0.114, 1.626, 1.235, 0.083, 0x247b8b);
  for (const island of plan.islands) {
    const u = x + island.x * 0.0078,
      v = y - (island.z + 15) * 0.00622;
    const r = island.radius * 0.0058;
    f(u, v - r * 0.7, 0.148, r * 2, r * 1.4, 0.061, 0xffda89);
    f(u + r * 0.11, v - r, 0.148, r * 1.31, r * 2, 0.061, 0xffda89);
    f(u, v - r * 0.52, 0.192, r * 1.25, r * 0.989, 0.056, island.index === 0 ? vermilion : 0x9fbd59);
  }
  for (const s of [-1, 1]) {
    f(x + 0.874 * s, y - 0.096, 0.106, 0.042, 0.205, 0.053, brass);
    f(x + 0.872 * s, y - 0.056, 0.159, 0.037, 0.078, 0.047, honey);
  }
}

// The room is five cells across. Keep the centre of the door and the ladder
// on the back wall open, with thin fittings over the original solid furniture.
export function quarters(loft: boolean) {
  const m = new MicroModel(32);
  const { integer: ri, pick } = gardenNoise(loft ? 946 : 2417);
  chart(m);
  for (let i = 0; i < 4; ++i) {
    const f = face(m, i, 0, -3);
    f(0, 2.83, 2.46, 5, 0.172, 0.155, cedar);
    f(0, 2.784, 2.41, 5, 0.065, 0.087, wood);
    for (const s of [-1, 1]) {
      const a = s * (i % 2 ? 1 : 2);
      f(s * 2.435, 0, 2.44, 0.128, 3, 0.13, timber);
      if (i === 0) continue;
      f(a, 0.88, 2.45, 1.176, 0.152, 0.133, cedar);
      f(a, 0.97, 2.405, 1.191, 0.07, 0.142, oak);
      f(a, 1.023, 2.462, 0.076, 1.83, 0.079, cedar);
      f(a, 2.12, 2.46, 1.065, 0.066, 0.073, cedar);
      for (const v of [-1, 1]) f(a + v * 0.501, 1.02, 2.46, 0.098, 1.87, 0.103, wood);
    }
  }
  for (const z of [-1.185, -3, -4.815]) {
    m.box(0, 2.817, z, 4.98, 0.183, 0.176, cedar);
    for (const s of [-1, 1]) {
      m.box(s * 2.255, 2.788, z, 0.181, 0.179, 0.217, navy);
      m.box(s * 2.26, 2.747, z, 0.087, 0.084, 0.092, brass);
    }
  }
  // Inlaid rug, with a clear border and small woven chevrons.
  const color = loft ? 0xa13d30 : teal;
  m.box(0.6, 0.004, -2.74, 1.677, 0.035, 2.62, navy);
  m.box(0.6, 0.026, -2.74, 1.503, 0.039, 2.417, color);
  for (const s of [-1, 1]) {
    m.box(0.6 + s * 0.69, 0.042, -2.74, 0.063, 0.03, 2.32, honey);
    for (let j = -5; j <= 5; ++j) {
      m.box(0.6 + j * 0.136, 0.014, -2.74 + s * 1.366, 0.08, 0.033, 0.132, cream);
      m.box(0.6 + j * 0.128, 0.054, -2.74 + s * (0.85 + Math.abs(j) * 0.056), 0.12, 0.032, 0.079, j % 2 ? cream : gold);
    }
  }
  // Leather-bound pilot books, under the existing reading lamp.
  for (let k = 0; k < 5; k++) {
    const y = k * 0.408;
    m.box(-1.948, y, -4, 1.161, 0.083, 1.061, cedar);
    m.box(-1.379, y, -4, 0.067, 0.045, 1.071, oak);
    m.box(-1.46, y + 0.067, -4, 0.14, 0.34, 1, mahogany);
    for (let j = 0; j < 7; j++) {
      const z = -4.39 + j * 0.127,
        h = ri(7, 10) / 32,
        x = -1.371 + ri(0, 2) / 32;
      m.box(x, y + 0.075, z, 0.13, h, 0.116, pick([0x763030, 0xbc5526, teal, wood, navy, 0x3a714d]));
      m.box(x + 0.042, y + h - 0.031, z, 0.074, 0.035, 0.098, gold);
      if (j % 3 === 1) m.box(x + 0.042, y + 0.115, z, 0.075, 0.039, 0.071, cream);
    }
  }
  m.box(-1.99, 2.006, -4, 1.134, 0.092, 1.118, wood);
  for (const d of [-1, 1]) {
    const x = d * 2,
      z = d === 1 ? -1 : -3;
    m.box(x, 0.907, z, 1.057, 0.128, 1.055, wood);
    m.box(x, 0.97, z, 1.093, 0.041, 1.085, honey);
    for (const i of [-1, 1]) m.box(x + i * 0.374, 0.028, z + 0.392, 0.124, 0.857, 0.122, cedar);
  }
  if (loft) {
    m.box(1.986, 0.936, -4.53, 1.086, 0.104, 2.114, navy);
    m.box(1.993, 1, -4.76, 1.073, 0.172, 1.46, teal);
    m.box(2, 1.155, -4.186, 1.078, 0.093, 0.211, cream);
    m.box(2, 1.027, -3.745, 0.834, 0.248, 0.418, white);
    for (const s of [-1, 1]) m.box(2 + s * 0.486, 0.038, -5.39, 0.079, 1.382, 0.135, oak);
  }
  return m;
}
