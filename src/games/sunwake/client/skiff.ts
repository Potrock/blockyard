import { MicroModel, type Sail } from '@platform/art';
import {
  brass,
  cedar,
  compass,
  cream,
  face,
  gold,
  honey,
  iron,
  lamp,
  mahogany,
  navy,
  oak,
  rope,
  steel,
  teal,
  timber,
  white,
  wood,
} from './craft';

const cloth = {
  coral: [0xa82519, 0xed3b1e, 0xfb592a, 0xff7d36],
  teal: [0x0d4a63, 0x00808c, 0x10a7ad, 0x41cec2],
  sun: [0xcf5d17, 0xf2951a, 0xffb320, 0xffd344],
  night: [0x112339, 0x204264, 0x265b83, 0x357898],
};

/** The waterline is Y=0, bow is +Z. Keep the rider's seat at .43 m and
 * both wheel grips .28 m from centre at the skiff controller's hand targets. */
export function skiff(sail: Sail) {
  const m = new MicroModel(32);
  const [shade, dye, paint, bright] = cloth[sail];
  const nose = face(m, 0, 0, 0),
    stern = face(m, 2, 0, 0);
  // Caulked planks and a flared, painted hull. Each higher strake has more beam.
  for (let j = -16; j <= 20; j++) {
    const z = j * 0.14;
    const r = 1.57 - (j < -9 ? (-9 - j) * 0.069 : j > 5 ? (j - 5) ** 1.69 * 0.0143 : 0);
    const bow = Math.max(0, j - 7),
      aft = Math.max(0, -j - 8);
    const lift = bow * bow * 0.0032 + aft * aft * 0.0054;
    m.box(0, -0.38, z, 2 * r * 0.74, 0.42, 0.148, iron);
    m.box(0, -0.17, z, 2 * r * 0.92, 0.345, 0.15, navy);
    m.box(0, 0.091, z, r * 1.958, 0.231, 0.156, dye);
    m.box(0, 0.318, z, r * 2, 0.081, 0.154, gold);
    m.box(0, 0.397, z, r * 2, 0.035, 0.155, oak);
    for (const s of [-1, 1]) {
      const x = s * (r - 0.027);
      m.box(x, 0.31, z, 0.223, 0.432 + lift, 0.162, timber);
      m.box(x, 0.454, z, 0.252, 0.12 + lift, 0.163, wood);
      m.box(x, 0.598 + lift, z, 0.246, 0.16, 0.16, shade);
      m.box(x, 0.733 + lift, z, 0.252, 0.115, 0.165, paint);
      m.box(x, 0.846 + lift, z, 0.284, 0.101, 0.17, mahogany);
      m.box(x, 0.941 + lift, z, 0.263, 0.064, 0.158, oak);
      if (j % 5 === 1 || j % 5 === -4 || j === -16) {
        m.box(x, 0.3, z, 0.305, 0.69 + lift, 0.154, steel);
        m.box(x, 0.912 + lift, z, 0.327, 0.121, 0.196, gold);
        m.box(x + s * 0.161, 0.55 + lift, z, 0.044, 0.069, 0.085, honey);
      }
    }
  }
  for (let j = -5; j <= 5; j++) {
    const dz = Math.abs(j) > 4 ? 0.63 : Math.abs(j) > 3 ? 0.268 : 0;
    m.box(j * 0.234, 0.35, -0.042, 0.217, 0.087, 3.92 - dz, j % 2 ? 0xe9ac66 : 0xd99753);
    for (const t of [-1.52, 1.14]) m.box(j * 0.234, 0.41, t, 0.046, 0.039, 0.071, timber);
  }
  // Transom and stern benches. A light lives in each high corner.
  m.box(0, 0.21, -2.214, 2.14, 1.067, 0.252, cedar);
  m.box(0, 0.46, -2.313, 2.03, 0.62, 0.128, navy);
  m.box(0, 1.081, -2.348, 2.138, 0.107, 0.142, paint);
  m.box(0, 1.214, -2.213, 2.224, 0.115, 0.39, oak);
  stern(0, 0.446, 2.412, 0.689, 0.671, 0.14, iron);
  compass(stern, 0, 0.776, 2.554, 0.713, gold, 0x5cf4e0);
  m.box(0, 0.421, -1.783, 2.287, 0.162, 0.757, cedar);
  for (let i = 0; i < 3; i++) m.box(0, 0.583, -1.508 - i * 0.249, 2.276, 0.082, 0.225, i % 2 ? oak : 0xc67c3e);
  for (const s of [-1, 1]) {
    const x = s * 1.044;
    m.box(x, 0.548, -1.958, 0.279, 0.613, 0.279, mahogany);
    m.box(x, 1.092, -1.958, 0.424, 0.144, 0.406, brass);
    lamp(m, x, 1.222, -1.958, 0.74);
    m.box(s * 1.191, 0.43, -0.132, 0.305, 0.21, 2.54, timber);
    m.box(s * 1.191, 0.647, -0.132, 0.315, 0.042, 2.49, oak);
    for (let i = 0; i < 5; i++) {
      const x = s * (1.31 + 0.075 * i);
      m.box(x, 0.819, -1.017 + i * 0.073, 0.095, 0.181, 0.169, gold);
    }
    // Pair of sweeps secured to the thole pins.
    m.box(s * 1.69, 0.64, 0.5, 0.126, 0.461, 0.135, steel);
    m.line(s * 1.67, 1.036, 0.738, s * 1.94, 0.342, -1.228, 0.103, wood);
    m.line(s * 1.81, 0.61, -0.735, s * 1.951, 0.326, -1.295, 0.166, oak);
    m.box(s * 1.946, 0.294, -1.31, 0.199, 0.158, 0.169, dye);
    for (const z of [-1.46, 0.52]) m.box(s * 1.714, 0.93, z, 0.181, 0.161, 0.118, brass);
    // The fore-stays lie beyond the canvas, leaving its device clear from astern.
    m.line(s * 0.219, 1.394, 2.763, s * 0.059, 5.193, 1.26, 0.06, 0x704332);
    m.line(s * 1.375, 1.003, 0.56, s * (s < 0 ? 1.96 : 1.518), 2.146, s < 0 ? 1.31 : 2.071, 0.063, 0xbf8a51);
    m.box(s * 1.378, 0.763, 0.56, 0.116, 0.419, 0.144, gold);
  }
  // A coiled painter, a small locker and brass fittings by the foredeck.
  for (let i = 0; i < 6; i++) {
    m.box(0, 0.42, 1.671 + i * 0.187, 1.94 - i * 0.268, 0.158 + i * 0.051, 0.21, i % 2 ? oak : wood);
  }
  for (const x of [-0.765, 0.765]) {
    m.box(x, 0.418, 0.847, 0.433, 0.281, 0.5, cedar);
    m.box(x, 0.694, 0.847, 0.454, 0.077, 0.527, teal);
    m.box(x, 0.565, 0.589, 0.115, 0.165, 0.061, gold);
  }
  for (let j = 0; j < 35; j++) {
    const a = j * 0.456,
      r = 0.245 - j * 0.005;
    m.box(-0.526 + r * Math.cos(a), 0.551 + j * 0.001, 1.736 + r * Math.sin(a), 0.102, 0.087, 0.099, rope);
  }
  m.box(0, 0.25, 2.807, 0.213, 1.337, 0.167, cedar);
  m.box(0, 1.392, 2.879, 0.3, 0.265, 0.289, gold);
  nose(0, 1.49, 3, 0.205, 0.272, 0.182, 0xffff9e, 0.45);
  for (const s of [-1, 1]) m.line(0.094 * s, 1.39, 2.89, 0.338 * s, 1.584, 2.662, 0.099, honey);
  // Brass boss and eight hand-turned handles.
  m.box(0, 0.416, 0.62, 0.2, 0.843, 0.242, timber);
  m.box(0, 0.452, 0.62, 0.327, 0.142, 0.326, steel);
  m.box(0, 1.141, 0.537, 0.171, 0.156, 0.312, gold);
  for (let j = 0; j < 24; ++j) {
    const a = (j * Math.PI) / 12,
      u = Math.cos(a),
      v = Math.sin(a);
    m.box(0.267 * u, 1.14 + 0.267 * v, 0.42, 0.091, 0.094, 0.083, timber);
    if (j % 3) continue;
    m.line(0, 1.154, 0.42, u * 0.353, 1.154 + v * 0.353, 0.42, 0.063, cedar);
    m.box(u * 0.343, 1.139 + v * 0.343, 0.42, 0.081, 0.091, 0.098, honey);
  }
  m.box(0, 1.112, 0.379, 0.166, 0.151, 0.116, brass);
  m.box(0, 1.143, 0.31, 0.085, 0.088, 0.053, 0x5ecbc4);
  // Spar, mast foot, bronze collars and forked burgee.
  m.box(0, 0.417, 1.26, 0.164, 5.548, 0.17, timber);
  m.box(0, 0.968, 1.266, 0.187, 4.862, 0.139, wood);
  m.box(0, 0.428, 1.26, 0.41, 0.434, 0.433, iron);
  for (const y of [0.855, 1.95, 2.177, 4.949, 5.265, 5.877]) {
    const w = y < 1 ? 0.439 : 0.241;
    m.box(0, y, 1.26, w, 0.118, w, gold);
  }
  m.box(0, 5.985, 1.26, 0.147, 0.127, 0.168, honey);
  for (let j = 0; j < 17; ++j) {
    const x = 0.087 + j * 0.076,
      y = 5.436 + 0.065 * Math.sin(x * 3.5),
      z = 1.26 + 0.108 * Math.sin(x * 5.1);
    const gap = Math.max(0, j - 10) * 0.028;
    const c = j === 4 || j === 5 ? honey : paint;
    m.box(x, y, z, 0.089, 0.242 - gap, 0.105, c);
    m.box(x, y + 0.23 + gap, z, 0.089, 0.239 - gap, 0.105, c);
  }
  m.box(-0.96, 2.113, 1.311, 2.23, 0.141, 0.128, cedar);
  m.box(0, 2.129, 1.67, 0.146, 0.131, 0.91, cedar);
  m.box(0.789, 2.127, 2.066, 1.752, 0.131, 0.139, timber);
  // Cut the two sails from strips of bowed cloth. Both faces carry the same
  // sun device, including the narrow rays on the bias of the main.
  for (let side = 0; side < 2; side++) {
    const n = side ? 29 : 38;
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1),
        y = 2.221 + 0.08 * j;
      const z = (side ? 2.06 - t * 0.662 : 1.358) + Math.sin(Math.PI * t) * (side ? 0.216 : 0.345);
      const w = (side ? 1.39 : 1.906) * (1 - t) + 0.094,
        x = (side ? 1 : -1) * (0.098 + w * 0.5);
      const band = j < 3 || j > n - 7 || j === n - 9;
      const c = band ? (j === 0 || j === n - 9 ? shade : j === n - 4 ? gold : paint) : j % 8 === 2 ? 0xf4e7c8 : cream;
      m.box(x, y, z, w, 0.092, 0.097, c);
      m.box((side ? 1 : -1) * 0.121, y, z, 0.092, 0.09, 0.116, j % 8 === 0 ? gold : dye);
      m.box((side ? 1 : -1) * (w + 0.064), y, z, 0.113, 0.09, 0.118, j % 8 === 0 ? bright : paint);
      for (const s of [-1, 1]) {
        if (j === 3) m.box(x, y, z + s * 0.064, w - 0.081, 0.092, 0.046, gold);
        if (side || j < 6 || j > 20) continue;
        const d = Math.abs(13 - j);
        const ray = [1.03, 0.616, 0.494, 0.371, 0.265, 0.159, 0.103, 0.082][d];
        const z1 = z + 0.067 * s;
        m.box(-0.686, y, z1, ray, 0.092, 0.062, d < 5 ? dye : paint);
        if (d <= 2) m.box(-0.686, y, z1 + s * 0.028, d < 2 ? 0.381 : 0.231, 0.09, 0.063, d ? gold : honey);
        if (d <= 1) m.box(-0.686, y, z1 + s * 0.061, d ? 0.095 : 0.169, 0.089, 0.062, d ? white : 0xfff08c, 0.074);
        if (d >= 2 && d <= 4) for (const sign of [-1, 1]) m.box(-0.686 + sign * d * 0.078, y, z1, 0.089, 0.082, 0.052, paint);
      }
    }
  }
  return m;
}
