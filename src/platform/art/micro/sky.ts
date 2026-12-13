import { MicroModel } from './model';
import { white, cream, gold, navy, steel } from './palette';

const iron = 0x142b3b;

/** A gull gliding along local +Z. Origin between the wings. */
export function gull() {
  const m = new MicroModel(40);
  m.box(0, -0.038, 0, 0.127, 0.193, 0.521, white);
  m.box(0, -0.038, 0, 0.225, 0.193, 0.423, white);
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

/** Stepped cumulus with a cool, level base. Shaped for the middle distance. */
export function cloud() {
  const m = new MicroModel(2);
  const bank = [0xadc8ed, 0xccddf4, 0xe2ecff, 0xf6f6ff, 0xfffbf8];
  for (const [x, z, r, h] of [
    [-10, 0, 4, 3],
    [-5, -1.5, 5, 5],
    [0, 1, 6, 7],
    [5.5, -1.5, 4, 4],
    [10, 0.5, 3.5, 2],
  ]) {
    for (let k = 0; k < h; k++) {
      const a = k / h;
      const w = Math.round(r * 2 * Math.sqrt(1 - a * a));
      const c = bank[Math.min(4, k)];
      m.box(x, k, z, w, 1, Math.round(w * 0.58), c, 0.14);
      m.box(x, k, z, Math.round(w * 0.65), 1, Math.round(w * 0.88), c, 0.14);
    }
  }
  return m;
}
