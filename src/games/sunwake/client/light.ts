import { MicroModel } from '@platform/art';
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
  sea,
  steel,
  teal,
  timber,
  vermilion,
  wood,
} from './craft';

/** Walk-in tower. Local zero is the floor, with the original climb on the north wall. */
export function lighthouse(fine = true) {
  const m = new MicroModel(fine ? 16 : 6);
  // Split at both door jambs. The same vertical opening continues up the
  // centre of the masonry and through the gallery floor at the ladder.
  function course(y: number, h: number, r: number, color: number, inside = 0, door = false, glow = 0) {
    const steps = Math.max(2, Math.floor(r * (fine ? 2.9 : 1.5)));
    const cuts = Array.from({ length: steps * 2 + 2 }, (_, j) => ((j - steps - 0.5) * r) / (steps + 0.5));
    if (inside) cuts.push(-inside, inside);
    if (door || inside) cuts.push(-0.53, 0.53);
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const x = (cuts[i - 1] + cuts[i]) / 2,
        w = cuts[i] - cuts[i - 1],
        v = Math.sqrt(r * r - x * x);
      const cut = Math.abs(x) < inside ? inside : 0;
      if (cut === 0) m.box(x, y, 0, w, h, 2 * v, color, glow);
      else {
        m.box(x, y, -(v + cut) * 0.5, w, h, v - cut, color, glow);
        if (!door || Math.abs(x) > 0.53) m.box(x, y, (v + cut) * 0.5, w, h, v - cut, color, glow);
      }
    }
  }
  const stripe = 0xf44925;
  course(-2, 1.54, 4.82, 0xad7049);
  course(-0.46, 0.32, 4.99, mahogany);
  course(-0.14, 0.14, 5.04, oak);
  if (fine)
    for (let j = 0; j < 49; j++) {
      const angle = (j * Math.PI * 2) / 49;
      const a = Math.cos(angle),
        b = Math.sin(angle);
      m.box(4.78 * a, -0.5, 4.78 * b, 0.57, 0.496, 0.57, j % 3 ? 0xc0773e : 0xcd8648);
      m.box(4.82 * a, -0.29, 4.82 * b, 0.59, 0.1, 0.59, cedar);
    }
  const r = (y: number) => 4.02 - y * 0.116;
  for (let i = 0; i < 28; i++) {
    const y = i * 0.5;
    const c = y < 1 ? iron : y < 1.35 ? brass : y < 2 ? navy : y < 5 ? cream : y < 8 ? stripe : y < 11 ? cream : stripe;
    course(y, 0.5, r(y), c, 1.515, y < 3);
  }
  for (const [y, c] of [
    [0.05, navy],
    [0.76, gold],
    [1.25, steel],
    [1.88, brass],
    [4.94, 0xe3cfa8],
    [5, 0xca381d],
    [7.89, 0xc83b20],
    [8, 0xffe9bc],
    [10.91, 0xe4cda9],
    [11, vermilion],
    [12.26, iron],
    [12.51, gold],
    [12.79, navy],
  ]) {
    if (!fine && y > 2 && y < 12) continue;
    course(y, y < 2 || y > 12 ? 0.22 : 0.12, r(y) + (y < 2 || y > 12 ? 0.15 : 0.043), c, 1.52, y < 3);
  }
  // A second frame on the inner side of each slit illuminates the climb.
  if (fine)
    for (const s of [-1, 1]) {
      m.box(s * 1.45, 0.04, -1.4, 0.12, 13.96, 0.2, cedar);
      m.box(s * 1.45, 0.04, 1.4, 0.12, 13.96, 0.2, cedar);
      for (const y of [3, 6, 9]) {
        m.box(s * 1.49, y - 0.06, 0, 0.14, 1.65, 0.99, steel);
        m.box(s * 1.406, y + 0.062, 0, 0.127, 1.39, 0.86, brass);
        m.box(s * 1.34, y + 0.18, 0, 0.116, 1.14, 0.65, 0xffde82, 0.32);
        m.box(s * 1.29, y + 0.69, 0, 0.086, 0.11, 0.65, navy);
        m.box(s * 1.29, y + 0.18, 0, 0.086, 1.14, 0.105, navy);
        m.box(s * 1.42, y - 0.22, 0, 0.2, 0.13, 2.97, wood);
        m.box(0, y - 0.22, s * 1.43, 2.96, 0.13, 0.153, wood);
        m.box(s * 0.57, y - 0.33, -1.412, 0.127, 0.375, 0.23, honey);
      }
    }
  // Deep casements with oxidised metal eyebrows. Leave the approach in front free.
  for (let s = 0; s < 4; s++) {
    const f = face(m, s, 0, 0);
    for (const y of [3, 6, 9]) {
      if (!s && y === 3) continue;
      const d = r(y);
      f(0, y - 0.12, d, 1.1, 1.77, 0.36, steel);
      f(0, y + 0.02, d + 0.18, 0.82, 1.48, 0.165, brass);
      f(0, y + 0.15, d + 0.26, 0.63, 1.23, 0.12, 0xffc04e, 0.25);
      f(0, y + 0.3, d + 0.28, 0.63, 0.77, 0.135, 0xffe991, 0.24);
      f(0, y - 0.18, d + 0.19, 1.37, 0.24, 0.57, navy);
      f(0, y + 1.5, d + 0.19, 1.29, 0.15, 0.55, teal);
      if (fine) {
        f(0, y + 0.13, d + 0.37, 0.075, 1.26, 0.08, cedar);
        f(0, y + 0.73, d + 0.36, 0.75, 0.088, 0.11, cedar);
        for (const u of [-1, 1]) f(0.466 * u, y - 0.052, d + 0.21, 0.09, 1.54, 0.155, navy);
        f(0, y + 1.65, d + 0.06, 0.83, 0.187, 0.43, navy);
      }
    }
  }
  for (const s of [-1, 1]) {
    m.box(s * 0.81, 0.005, 3.74, 0.59, 3.3, 0.7, steel);
    m.box(s * 0.71, 0.03, 4.055, 0.31, 3.2, 0.19, teal);
    for (const y of [0.1, 2.9]) m.box(s * 0.875, y, 3.822, 0.7, 0.26, 0.83, brass);
    m.box(s * 1.38, 1.74, 3.91, 0.82, 0.22, 0.98, timber);
    lamp(m, s * 1.38, 1.94, 4.2, 0.87);
  }
  m.box(0, 3.02, 3.76, 2.18, 0.67, 0.68, navy);
  m.box(0, 3.22, 3.96, 2.53, 0.12, 0.56, gold);
  m.box(0, 3.58, 3.7, 2.57, 0.18, 0.89, teal);
  m.box(0, 3.08, 4.24, 0.95, 0.97, 0.19, iron);
  compass(face(m, 0, 0, 0), 0, 3.58, 4.382, 0.93);
  // Gallery corbels lean out under an overhanging drip edge.
  course(13, 0.44, 3.03, steel, 1.54);
  course(13.44, 0.47, 3.63, navy, 1.54);
  course(13.91, 0.37, 4.28, iron, 1.54);
  course(14.28, 0.36, 4.55, navy, 1.54);
  course(14.64, 0.125, 4.65, gold, 1.54);
  course(14.765, 0.235, 4.53, steel, 1.54);
  m.box(0, 14, 0.52, 3.25, 1, 2.11, wood);
  for (const s of [-1, 1]) m.box(s * 1.045, 14, -1.05, 1.05, 1, 1.15, wood);
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 12,
      u = Math.cos(a),
      v = Math.sin(a),
      x = u * 4.09,
      z = v * 4.09;
    if (j % 2 === 0) {
      m.box(u * 2.72, 12.05, v * 2.72, 0.46, 1.61, 0.46, navy);
      m.box(u * 3.08, 12.84, v * 3.08, 0.63, 0.88, 0.63, steel);
      m.box(u * 3.43, 13.3, v * 3.43, 0.58, 0.78, 0.58, navy);
      if (fine) m.box(u * 4.43, 14.34, v * 4.43, 0.31, 0.22, 0.31, honey);
    }
    m.box(x, 14.94, z, 0.18, 1.32, 0.18, navy);
    m.box(x, 16.24, z, 0.22, 0.17, 0.22, gold);
  }
  for (const y of [15.56, 16.14])
    for (let j = 0; j < 104; j++) {
      const a = (j * Math.PI) / 52;
      m.box(4.09 * Math.cos(a), y, 4.09 * Math.sin(a), 0.3, 0.12, 0.31, y > 16 ? oak : steel);
    }
  // The light has a clear route past its north side. Its staggered lenses emit
  // independently of the cast housing, including in the night half of a voyage.
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      m.box(2 * u, 15, 2 * v, 0.53, 4.11, 0.53, steel);
      m.box(2 * u, 15.31, 2 * v, 0.561, 3.43, 0.561, navy);
      for (const y of [15, 18.65]) m.box(2 * u, y, 2 * v, 0.74, 0.4, 0.74, brass);
      if (fine) {
        m.box(2.3 * u, 15.72, 2 * v, 0.12, 2.64, 0.19, teal);
        m.box(2 * u, 15.72, 2.3 * v, 0.19, 2.64, 0.12, teal);
      }
    }
  for (const [y, h, w, c] of [
    [15, 0.43, 2.79, iron],
    [15.43, 0.22, 2.97, brass],
    [15.65, 0.29, 2.62, gold],
    [18, 0.36, 2.74, gold],
    [18.36, 0.64, 2.96, steel],
  ])
    m.box(0, y, 0.45, w, h, 2.01, c);
  for (let j = 0; j < 11; j++) {
    const t = j / 10;
    const w = 1.04 + 0.42 * Math.sin(Math.PI * t);
    const c = j === 0 || j === 10 ? 0xffb524 : j % 2 ? 0xffda4e : 0xfff2a2;
    m.box(0, 15.92 + j * 0.19, 0.35, w * 2, 0.215, 1.73, c, 0.54);
    m.box(0, 15.92 + j * 0.19, 0.35, 1.82, 0.215, w * 1.43, c, 0.49);
  }
  course(18.86, 0.25, 3.67, navy);
  course(19.11, 0.17, 3.99, brass);
  course(19.28, 0.28, 4.23, iron);
  course(19.56, 0.19, 4.36, teal);
  for (let j = 0; j < 11; ++j) {
    const rad = 3.92 - 0.32 * j;
    course(19.75 + j * 0.24, 0.25, rad, [0xe84520, 0xf55524, 0xf06a2d][j % 3]);
    if (fine) course(19.75 + j * 0.24, 0.08, rad + 0.08, 0xc7391b);
  }
  course(22.34, 0.28, 0.88, navy);
  course(22.62, 0.44, 0.55, gold);
  m.box(0, 23, 0, 0.25, 4, 0.25, mahogany);
  m.box(0, 26.86, 0, 0.46, 0.36, 0.46, honey);
  for (let j = 0; j < 24; j++) {
    const x = 0.21 + j * 0.178,
      z = 0.16 * Math.sin(x * 2.3),
      y = 24.81 + 0.16 * Math.sin(x * 1.7);
    const notch = Math.max(0, j - 15) * 0.074;
    for (const s of [-1, 1])
      m.box(
        x,
        y + 0.806 + (s === 1 ? notch : -0.811),
        z,
        0.215,
        0.82 - notch,
        0.22,
        j === 3 || j === 4 ? gold : j > 20 ? sea : teal,
      );
  }
  return m;
}
