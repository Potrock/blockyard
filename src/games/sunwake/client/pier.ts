import { Micro, MicroModel } from '@platform/art';
import {
  barrel,
  bevel,
  brass,
  cedar,
  cream,
  gardenNoise,
  gold,
  honey,
  iron,
  mahogany,
  navy,
  oak,
  rope,
  steel,
  teal,
  timber,
  vermilion,
  wood,
} from './craft';

export function socket() {
  const m = new MicroModel(32);
  m.box(0, -0.96, 0, 0.69, 0.97, 0.69, timber);
  m.box(0, -0.95, 0, 0.73, 0.19, 0.73, navy);
  m.box(0, -0.97, 0, 0.796, 0.09, 0.796, iron);
  m.box(0, -0.764, 0, 0.71, 0.061, 0.71, brass);
  for (let j = 0; j < 3; j++) {
    const r = j === 1 ? 0.78 : 0.74;
    bevel(m, 0, -0.585 + j * 0.096, 0, r, 0.08, r, j === 1 ? 0xc48c54 : rope, 0.083);
  }
  m.box(0, -0.196, 0, 0.73, 0.17, 0.73, steel);
  m.box(0, -0.051, 0, 0.8, 0.081, 0.8, gold);
  m.box(0, 0.022, 0, 0.664, 0.068, 0.664, iron);
  for (const s of [-1, 1])
    for (const b of [-1, 1]) {
      m.box(s * 0.36, -0.755, b * 0.36, 0.126, 0.616, 0.126, navy);
      m.box(s * 0.36, -0.677, b * 0.36, 0.129, 0.084, 0.129, brass);
      m.box(s * 0.36, -0.321, b * 0.36, 0.129, 0.067, 0.129, brass);
    }
  return m;
}

/** Compass marquetry sunk into the boards. */
function rose(m: MicroModel, z: number) {
  const n = 13;
  for (let j = -n; j <= n; j++) {
    const x = j / 16;
    const a = Math.abs(j);
    const h = Math.round(Math.sqrt(n * n - a * a));
    m.box(x, 0.035, z, 0.063, 0.029, (h * 2 + 1) / 16, 0x965432);
    if (h < 4) continue;
    m.box(x, 0.035, z, 0.063, 0.029, (h * 2 - 1) / 16, 0xf0bb67);
    if (h > 6) m.box(x, 0.035, z, 0.063, 0.029, (h * 2 - 4) / 16, 0x945937);
    const w = a === 0 ? 11 : Math.max(0, 10 - a * 3, a <= 10 ? Math.round((10 - a) * 0.31) : 0);
    if (a <= 10) {
      m.box(x, 0.035, z, 0.063, 0.029, (w * 2 + 1) / 16, cream);
      m.box(x, 0.035, z + ((j > 0 ? -1 : 1) * w) / 32, 0.063, 0.029, (w + 1) / 16, gold);
    }
  }
  m.box(0, 0.035, z, 0.27, 0.029, 0.27, brass);
  m.box(0, 0.035, z, 0.129, 0.029, 0.128, honey);
}

function lines(m: MicroModel, x: number, z0: number, z1: number) {
  const n = Math.round((z1 - z0) * 12);
  for (let i = 0; i < n; i++) {
    const t = i / n,
      y = 0.84 - 1.23 * t * (1 - t);
    m.box(x, y, z0 + (z1 - z0) * t, 0.084, 0.105, 0.125, i % 6 === 0 ? 0xc58a4f : rope);
  }
}

/** A wharf starts halfway behind the first pair of lights, +Z towards the sea. */
export function finger(home: boolean, side = 0) {
  const m = new MicroModel(32);
  const { pick, integer: ri } = gardenNoise(home ? 123 : 234);
  const width = home ? 5 : 3,
    len = home ? 12 : 7;
  const r = (width - 1) * 0.5,
    start = home ? -1.5 : -0.5;
  const end = start + len;
  m.box(0, -0.104, (end + start) * 0.5, width, 0.12, len, 0x98522b);
  const boards = [0xd79754, 0xe6a862, 0xdd9f5f, 0xd89956];
  for (let i = 0; i < len * 2; i++) {
    const z = start + 0.25 + i * 0.5;
    m.box(0, -0.06, z, width - 1.38, 0.092, 0.474, pick(boards));
    for (const s of [-1, 1]) {
      m.box(s * (width * 0.5 - 0.815), 0.004, z, 0.068, 0.034, 0.086, timber);
      m.box(s * (width * 0.5 - 0.346), -0.09, z, 0.68, 0.152, 0.51, i % 6 === 0 ? 0x9c552f : 0xb06a37);
    }
    if (i % 3 === 1) m.box(ri(-10, 10) / 18, 0.012, z + 0.165, 0.59, 0.02, 0.046, 0xca8b4b);
  }
  for (const s of [-1, 1]) {
    const x = s * width * 0.5;
    m.box(x - s * 0.061, -0.88, end - len / 2, 0.19, 0.837, len, cedar);
    for (const y of [-0.84, -0.16]) m.box(x, -0.03 + y, end - len / 2, 0.216, 0.145, len, wood);
    m.box(x, -0.616, end - len / 2, 0.172, 0.074, len, oak);
    m.box(x - s * 0.68, 0.025, end - len / 2, 0.078, 0.057, len, 0xfac572);
    for (let j = 0; j < len; j += 2) {
      m.box(x, -0.82, start + 0.57 + j, 0.29, 0.816, 0.265, navy);
      m.box(x, -0.21, start + 0.57 + j, 0.331, 0.12, 0.147, brass);
      m.box(x, -0.71, start + 0.57 + j, 0.331, 0.12, 0.147, brass);
    }
    if (side === 0 || side === s) lines(m, r * s, 0, len - 2);
    for (const z of [0, len - 2]) {
      if (side && s !== side) continue;
      for (const y of [-1.81, -1.675, -0.84, -0.71]) m.box(s * r, y, z, 0.823, 0.12, 0.823, y < -1 ? 0x3b5556 : brass);
      m.box(s * r, -1.56, z, 0.861, 0.58, 0.861, navy);
    }
  }
  for (const s of [-1, 1]) {
    const x = s * (r * 0.5 + 0.496);
    m.box(x, -0.94, end, r, 0.59, 0.175, cedar);
    m.box(x, -0.311, end, r, 0.215, 0.239, navy);
    m.box(x, -0.106, end, r, 0.078, 0.185, gold);
    for (const t of [-1, 1]) m.box(x + t * r * 0.338, -0.301, end, 0.128, 0.115, 0.252, honey);
  }
  if (home) rose(m, 1.11);
  if (!home && !side) rose(m, 2.48);
  return m;
}

export function quay() {
  // This strip spans the harbour frontage. Break the long surfaces up with
  // lapped timber ends, knee braces and turquoise rubbing strips.
  const m = new MicroModel(16);
  const { pick } = gardenNoise(83);
  for (let j = -18; j <= 18; j++) {
    const x = j;
    if (Math.abs(j) > 2 && (Math.abs(j) < 13 || Math.abs(j) > 15)) {
      m.box(x, -0.927, 3.51, 1, 0.95, 0.103, mahogany);
      for (const y of [-0.868, -0.571, -0.27]) m.box(x, y, 3.586, 1, 0.225, 0.172, y > -0.5 ? 0xb46831 : 0x9a4c29);
      m.box(x, -0.845, 3.65, 1, 0.184, 0.16, teal);
      if (j % 2 === 0) {
        m.box(x, -0.971, 3.65, 0.215, 0.986, 0.236, steel);
        m.box(x, -0.128, 3.703, 0.151, 0.13, 0.19, honey);
        m.box(x, -0.758, 3.703, 0.151, 0.13, 0.19, brass);
      }
    }
    for (const z of [-2, 3]) {
      m.box(x, -0.045, z, 1, 0.096, 0.95, pick([0xb87240, 0xad6234, 0xb9693b]));
      for (const s of [-1, 1]) m.box(x + s * 0.34, 0.026, z, 0.125, 0.04, 0.112, cedar);
      m.box(x, 0.025, z + 0.44, 1, 0.046, 0.063, oak);
    }
  }
  return m;
}

export function ring() {
  const m = new MicroModel(32);
  for (let j = 0; j < 44; ++j) {
    const a = (j * Math.PI) / 22;
    const x = Math.cos(a),
      y = Math.sin(a);
    const c = Math.abs(y * x) < 0.255 ? cream : vermilion;
    m.box(x * 0.477, y * 0.477 - 0.142, 0, 0.288, 0.288, 0.27, c);
    m.box(x * 0.48, y * 0.48 - 0.103, 0.148, 0.186, 0.206, 0.09, c);
    m.box(x * 0.47, y * 0.47 - 0.094, -0.121, 0.16, 0.189, 0.08, c);
    m.box(x * 0.669, y * 0.669 - 0.043, 0, 0.105, 0.094, 0.088, rope);
  }
  for (const s of [-1, 1]) m.line(0.17 * s, 0.486, 0, 0.077 * s, 0.96, 0, 0.083, rope);
  // A right-angled strap turns down from the rope and bites into the fascia.
  m.box(0, 0.822, -0.178, 0.232, 0.165, 0.54, steel);
  m.box(0, 0.546, -0.34, 0.222, 0.406, 0.228, navy);
  m.box(0, 0.784, -0.297, 0.282, 0.082, 0.256, brass);
  m.box(0, 0.827, 0, 0.263, 0.176, 0.232, steel);
  m.box(0, 0.866, 0.11, 0.127, 0.104, 0.11, gold);
  return m;
}

export function tackle() {
  const m = new MicroModel(24);
  barrel(m, 0.58, 0, 0);
  barrel(m, -0.57, 0, -0.01, 0.89);
  barrel(m, -0.017, 0, -0.77, 0.825);
  for (let k = 0; k < 3; k++)
    for (let j = 0; j < 28; j++) {
      const a = (j * Math.PI) / 14,
        r = 0.287 - k * 0.065;
      m.box(0.546 + r * Math.cos(a), 1.239 + k * 0.061, r * Math.sin(a), 0.128, 0.096, 0.115, j % 3 ? rope : 0xcf934c);
    }
  return m;
}

/** Short runs of shipwright's steps from the village and quay. The timber
 * caps rise just above the existing one-block landings. */
export function stairs(village: boolean) {
  const m = new MicroModel(24);
  const g = new Micro.Garden(m, 3468);
  const { pick } = gardenNoise(935);
  const width = village ? 5 : 3;
  for (let j = 0; j < (village ? 3 : 2); j++) {
    const front = 0.5 - j;
    m.box(0, j, front, width, 1, 0.058, mahogany);
    for (let k = 0; k < 3; k++) {
      const color = pick([0x975531, 0xae6640, 0xa35932, 0xb76b39]);
      m.box(0, j + 0.044 + k * 0.276, front + 0.017, width, 0.257, 0.123, color);
      m.box(0, j + 0.151 + k * 0.269, front + 0.056, width * 0.86, 0.044, 0.06, 0x975431);
      for (const s of [-1, 1])
        m.box((width * 0.5 - 0.409) * s, j + 0.143 + k * 0.271, front + 0.092, 0.089, 0.086, 0.055, cedar);
      m.box(0, j + 0.991, -j + (k - 1) * 0.322, width, 0.058, 0.309, k === 2 ? 0xe1974f : 0xd39454);
    }
    m.box(0, j + 0.89, front + 0.007, width, 0.143, 0.201, wood);
    m.box(0, j + 0.964, front + 0.062, width, 0.079, 0.144, 0xf7ba6d);
    for (const s of [-1, 1]) {
      const x = (width / 2 - 0.131) * s;
      m.box(x, j + 0.009, front + 0.073, 0.251, 1, 0.165, navy);
      m.box(x, j + 1, -j, 0.263, 0.091, 1.193, steel);
      m.box(x, j + 0.768, front + 0.162, 0.256, 0.109, 0.062, brass);
      m.box(x, j + 0.179, front + 0.163, 0.103, 0.096, 0.064, gold);
      for (const z of [-0.373, 0.375]) m.box(x, j + 1.072, -j + z, 0.125, 0.061, 0.128, honey);
      if (!village) continue;
      const edge = s * 3.46;
      m.box(edge, j + 0.806, front + 0.016, 1.934, 0.17, 0.151, 0xe7b16e);
      m.box(edge, j + 0.44, front + 0.046, 1.957, 0.142, 0.087, 0xc98e58);
      m.box(edge, j + 0.117, front + 0.04, 0.155, 0.631, 0.097, 0xcb925d);
      if (j !== 1) continue;
      bevel(m, edge, j + 0.974, -j, 1.74, 0.44, 0.7, cedar, 0.094);
      m.box(edge, j + 1.27, -j, 1.775, 0.182, 0.73, wood);
      m.box(edge, j + 1.428, -j, 1.585, 0.084, 0.583, mahogany);
      for (const t of [-1, 1]) m.box(edge + t * 0.618, j + 0.96, -j + 0.341, 0.113, 0.512, 0.108, brass);
      for (let k = 0; k < 5; k++) {
        const x = edge - 0.57 + k * 0.282,
          h = k % 2 ? 0.61 : 0.37;
        g.fern(x, j + 1.42, -j, h + 0.38);
        if (k % 2 === 0) {
          m.box(x, j + 1.47, -j + 0.06, 0.087, 0.45, 0.084, 0x478536);
          m.box(x, j + 1.86, -j + 0.062, 0.347, 0.157, 0.208, k ? vermilion : cream);
          m.box(x, j + 1.877, -j + 0.076, 0.15, 0.137, 0.313, k ? vermilion : cream);
          m.box(x, j + 1.983, -j + 0.112, 0.146, 0.118, 0.152, gold);
        }
      }
      g.vine(edge + s * 0.4, j + 1.55, -j + 0.436, 0, 7);
    }
  }
  return m;
}
