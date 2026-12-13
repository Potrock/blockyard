import { MicroModel } from '@platform/art';
import {
  bevel,
  brass,
  cedar,
  compass,
  cream,
  face,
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

/** The lid swings back, opening toward the landing. */
export function coffer(open: boolean) {
  const m = new MicroModel();
  const front = face(m, 0, 0, 0);
  m.box(0, 0.061, 0, 1.736, 0.684, 1.187, mahogany);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      m.box(s * 0.776, 0, t * 0.508, 0.227, 0.421, 0.226, navy);
      m.box(s * 0.776, 0.056, t * 0.508, 0.271, 0.123, 0.267, brass);
      m.box(s * 0.776, 0.29, t * 0.508, 0.243, 0.076, 0.247, gold);
    }
    for (let j = 0; j < 3; j++) {
      const y = 0.154 + j * 0.177;
      m.box(0, y, s * 0.592, 1.712, 0.151, 0.109, j === 1 ? wood : timber);
      m.box(s * 0.86, y, 0, 0.08, 0.151, 1.173, j === 1 ? timber : wood);
    }
    m.box(s * 0.893, 0.324, 0, 0.116, 0.255, 0.585, navy);
    m.box(s * 0.964, 0.369, 0, 0.134, 0.133, 0.419, gold);
    m.box(s * 0.65, 0.206, 0, 0.14, 0.559, 1.367, brass);
    m.box(s * 0.65, 0.235, 0, 0.084, 0.473, 1.41, gold);
    for (const y of [0.321, 0.568]) m.box(s * 0.65, y, 0, 0.071, 0.08, 1.464, steel);
  }
  m.box(0, 0.648, 0, 1.851, 0.168, 1.311, iron);
  m.box(0, 0.777, 0, 1.871, 0.077, 1.342, gold);
  if (open) {
    m.box(0, 0.861, 0, 1.579, 0.041, 1.123, mahogany);
    const { integer, pick } = gardenNoise(1797);
    for (let k = 0; k < 46; k++) {
      const x = integer(-20, 20) / 32,
        z = integer(-12, 12) / 32;
      m.box(x, 0.848, z, 0.148, integer(1, 6) / 32, 0.165, pick([gold, brass, honey, 0xffce5a]));
    }
  }
  const lid = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, glow = 0) => {
    if (open) m.box(x, 0.859 + 0.666 + z - d * 0.5, -0.54 - y - h * 0.5, w, d, h, c, glow);
    else m.box(x, y + 0.85, z, w, h, d, c, glow);
  };
  lid(0, 0, 0, 1.788, 0.137, 1.24, steel);
  for (let j = -5; j <= 5; j++) {
    const z = j * 0.113,
      h = 0.45 - 0.008 * j * j;
    lid(0, 0.113, z, 1.72, h - 0.074, 0.129, j % 2 ? 0xe85420 : 0xd43c1e);
    for (const s of [-1, 1]) {
      lid(s * 0.653, 0.121, z, 0.155, h, 0.135, brass);
      lid(s * 0.653, h + 0.064, z, 0.124, 0.065, 0.134, gold);
      lid(s * 0.84, 0.154, z, 0.05, h - 0.052, 0.131, vermilion);
    }
  }
  lid(0, 0.02, 0, 1.841, 0.089, 1.316, brass);
  lid(0, 0.56, 0, 0.58, 0.046, 0.213, honey);
  if (open) {
    // Looking into the chest, see the reverse of the lid with a brass sun.
    front(0, 0.907, -0.523, 1.764, 1.212, 0.087, brass);
    front(0, 0.975, -0.464, 1.627, 1.065, 0.079, navy);
    for (const s of [-1, 1]) {
      front(s * 0.664, 0.957, -0.415, 0.08, 1.132, 0.087, wood);
      for (const h of [1.027, 1.921]) front(s * 0.664, h, -0.373, 0.068, 0.086, 0.076, honey);
      front(s * 0.521, 0.852, -0.404, 0.246, 0.155, 0.135, gold);
    }
    compass(front, 0, 1.504, -0.381, 0.996);
  }
  front(0, 0.447, 0.721, 0.394, 0.412, 0.165, navy);
  front(0, 0.508, 0.787, 0.29, 0.35, 0.111, brass);
  if (!open) {
    front(0, 0.641, 0.774, 0.359, 0.407, 0.146, gold);
    front(0, 0.807, 0.864, 0.204, 0.192, 0.099, 0xffdf67, 0.381);
    front(0, 0.594, 0.848, 0.079, 0.161, 0.065, iron);
    front(0, 0.67, 0.853, 0.131, 0.103, 0.071, iron);
  } else front(0, 0.635, 0.855, 0.126, 0.109, 0.052, iron);
  return m;
}

export function fruit() {
  const m = new MicroModel(48);
  for (let j = 0; j < 6; j++) {
    const w = 0.842 + j * 0.051;
    bevel(m, 0, 0.095 * j, 0, w, 0.092, w, j % 2 ? oak : wood, w * 0.246);
    if (j === 5) bevel(m, 0, 0.471, 0, 1.12, 0.096, 1.12, brass, 0.246);
  }
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8,
      u = Math.cos(a),
      v = Math.sin(a);
    for (let i = 0; i < 3; i++) {
      const d = 0.436 + i * 0.039;
      m.box(d * u, i * 0.156, d * v, 0.093, 0.165, 0.089, timber);
    }
  }
  for (let j = 0; j < 21; j++) {
    const a = (Math.PI * j) / 20;
    m.box(Math.cos(a) * 0.497, 0.513 + Math.sin(a) * 0.77, -0.05, 0.076, 0.154, 0.091, timber);
  }
  const tones = [0xf44429, 0xff9520, 0x95c737, 0xf85a21];
  for (let j = 0; j < 7; j++) {
    const a = (j * Math.PI) / 3,
      x = j === 6 ? 0 : 0.327 * Math.cos(a),
      z = j === 6 ? 0.11 : 0.338 * Math.sin(a),
      y = j === 6 ? 0.661 : 0.536;
    const c = tones[j % 4];
    bevel(m, x, y, z, 0.341, 0.257, 0.339, c, 0.051);
    m.box(x, y + 0.24, z, 0.237, 0.081, 0.244, c);
    m.box(x, y + 0.31, z, 0.05, 0.108, 0.044, cedar);
    m.box(x + 0.062, y + 0.35, z, 0.17, 0.064, 0.105, 0x4e9d37);
    m.box(x + 0.15, y + 0.401, z, 0.105, 0.047, 0.093, 0x8ec240);
    m.box(x - 0.076, y + 0.156, z + 0.147, 0.068, 0.084, 0.064, 0xffce57);
  }
  return m;
}

export function timberBundle() {
  const m = new MicroModel(40);
  for (const [i, [y, z, w]] of [
    [0.263, 0.281, 1.88],
    [0.284, -0.28, 1.516],
    [0.726, 0, 1.667],
  ].entries()) {
    for (let j = -4; j <= 4; j++) {
      const d = [0.552, 0.526, 0.451, 0.351, 0.177][Math.abs(j)];
      m.box(0, y - 0.038 + j * 0.061, z, w, 0.069, d, (j + i) % 3 === 0 ? wood : timber);
      for (const s of [-1, 1]) {
        const c = Math.abs(j) === 4 ? wood : oak;
        m.box(w * 0.5 * s, y - 0.034 + j * 0.061, z, 0.045, 0.067, d * 0.867, c);
        if (Math.abs(j) < 3) m.box((w * 0.5 + 0.018) * s, y - 0.042 + j * 0.061, z, 0.041, 0.061, d * 0.54, wood);
      }
    }
    for (const s of [-1, 1]) m.box(s * (w * 0.5 + 0.031), y - 0.068, z, 0.048, 0.133, 0.196, 0xf4b171);
  }
  for (const s of [-1, 1])
    for (let j = 0; j < 2; j++) {
      const x = s * (0.422 + 0.102 * j),
        c = j ? cream : rope;
      m.box(x, 0.012, 0, 0.094, 0.135, 0.828, c);
      m.box(x, 0.94, 0, 0.087, 0.098, 0.344, c);
      for (const t of [-1, 1]) {
        m.box(x, 0.092, t * 0.492, 0.094, 0.342, 0.16, c);
        m.line(x, 0.406, t * 0.511, x, 0.927, t * 0.119, 0.101, c);
      }
    }
  return m;
}

export function raft() {
  const m = new MicroModel(24);
  for (let j = -2; j <= 2; j++) {
    bevel(m, 0.376 * j, -0.186, 0, 0.361, 0.411, 1.684, j % 2 ? timber : wood, 0.068);
    for (const s of [-1, 1]) m.box(0.376 * j, 0.002, s * 0.777, 0.314, 0.151, 0.169, oak);
  }
  for (const s of [-1, 1]) {
    m.box(0, 0.163, 0.53 * s, 1.928, 0.137, 0.178, steel);
    m.box(0.646 * s, 0.262, 0, 0.157, 0.101, 1.553, rope);
  }
  m.box(0, 0.303, 0, 1.148, 1.043, 1.121, vermilion);
  for (const y of [0.28, 1.225]) {
    m.box(0, y, 0, 1.232, 0.138, 1.248, navy);
    m.box(0, y + 0.098, 0, 1.254, 0.085, 1.247, gold);
  }
  for (let j = 0; j < 4; j++) {
    const f = face(m, j, 0, 0);
    f(0.53, 0.462, 0.535, 0.132, 0.782, 0.133, brass);
    f(0, 0.69, 0.585, 0.61, 0.252, 0.091, 0xffe07d, 0.35);
    f(0, 0.544, 0.581, 0.268, 0.578, 0.096, 0xffe07d, 0.35);
    f(0, 0.707, 0.641, 0.225, 0.229, 0.066, honey, 0.26);
  }
  m.box(0.733, 0.247, 0.343, 0.103, 2.389, 0.105, mahogany);
  m.box(0.733, 2.559, 0.343, 0.195, 0.169, 0.18, teal);
  m.box(0.733, 2.684, 0.343, 0.137, 0.144, 0.14, 0xffdf66, 0.51);
  for (let j = 0; j < 14; j++) {
    const x = 0.688 - 0.095 * j,
      z = 0.34 + 0.067 * Math.sin(j * 0.572),
      y = 1.592 + 0.067 * Math.sin(j * 0.312);
    const gap = Math.max(0, j - 8) * 0.054;
    m.box(x, y - 0.1, z, 0.115, 0.838 - gap, 0.108, j < 3 ? vermilion : gold);
    m.box(x, y + 0.07, z, 0.116, 0.162, 0.123, cream);
  }
  return m;
}
