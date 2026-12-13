import { coastBuilders, Micro, MicroModel, type Island } from '@platform/art';
import type { Vec3 } from '@platform';
import { bevel, gardenNoise } from './craft';

const reef = [0x87554c, 0x9f6350, 0xbc805e, 0xdf9d6c, 0xf4bf81, 0xffd69a];
const basalt = [0x302c40, 0x45384c, 0x514459, 0x605167, 0x705b6b, 0x8e6570];

/** Follow the stepped collision contour even on the back of the islands.
 * Narrow ledges turn the larger courses into wind-cut sandstone and columnar basalt. */
export function stack(at: Vec3 & { height: number; radius: number; lava: boolean }, island: Island, fine = true) {
  const { height, radius, lava: hot } = at;
  const m = new MicroModel(fine ? 8 : 4);
  const shape = coastBuilders.stack({ x: 0, y: 0, z: 0 }, height, radius, hot);
  const garden = new Micro.Garden(m, 406 + height);
  const clear = [island.cache, island.timber, island.fruit];
  const p = hot ? basalt : reef;
  const { integer: ri, pick, sample } = gardenNoise(219 + radius * 113 + height);
  const weather = gardenNoise(701);
  shape.forEach((x, y, z, id) => {
    if (y >= height || y < -5) return;
    const wx = at.x + x,
      wz = at.z + z;
    // The trail builder cuts three-cell openings for the supplies after the rock
    // is placed. Repeat the cuts here, including the chest at Star Pool.
    if (y >= 0 && y < 3 && clear.some((p) => Math.abs(p.x - wx) <= 1 && Math.abs(p.z - wz) <= 1)) return;
    if (island.kind === 'lagoon' && Math.abs(wx - island.beacon.x) <= 2 && z >= 2 && y < (wx > island.beacon.x ? 12 : 14))
      return;
    if (island.kind === 'lagoon' && Math.abs(wx - island.beacon.x + 1) <= 1 && z <= -3 && y < 14) return;
    // Cut through the overhanging rim of the larger vent at the molten seam.
    if (hot && radius === 6 && y === 13 && z > 3 && x >= 0 && x <= 2) return;
    const band = Math.floor((y + Math.floor(x / 3) + 17) / 2) % 3;
    const cap = y === height - 1;
    const base = cap && !hot ? 0x628f39 : id === 'salt_stone' ? p[4] : id === 'reef_rim' ? p[3] : p[1 + band];
    m.box(x, y, z, 1, 1, 1, base);
    if (!fine || y < -2) return;
    const rim = !shape.get(x + 1, y, z) || !shape.get(x - 1, y, z) || !shape.get(x, y, z + 1) || !shape.get(x, y, z - 1);
    if (!rim) return;
    const exposed = !shape.get(x, y + 1, z);
    if (hot) {
      const side = ri(0, 1);
      const w = pick([0.44, 0.62, 0.81]);
      const c = pick(basalt.slice(1, 5));
      m.box(x, y, z, side ? 1.28 : w, 1, side ? w : 1.25, c);
      if (exposed && ri(0, 2)) m.box(x, y + 0.81, z, w, 0.19, w, p[4]);
      if (y > height - 5 && ri(0, 3) === 1) m.box(x, y + 0.18, z, 1.31, 0.126, 1.32, 0xfd5021, 0.28);
    } else {
      const r = pick([1.12, 1.22, 1.34]);
      const v = sample() * 0.32;
      m.box(x, y + v, z, r, 0.28, 1.16, cap ? p[3] : p[band + 1]);
      m.box(x, y + 0.35 + v, z, 1.15, 0.17, r, p[band + 2]);
      if (exposed || cap) {
        m.box(x, y + 0.65, z, 1.16, 0.34, 1.19, cap ? 0x527d35 : p[4]);
        m.box(x, y + 0.85, z, 1.32, 0.17, 1.28, cap ? 0x83b43c : p[3]);
        if (exposed && !cap && y > 2 && weather.integer(0, 4) < 3) {
          garden.moss(x, y + 0.956, z, 1.37);
          const u = x > 0 ? 1 : -1,
            v = z > 0 ? 1 : -1;
          if (Math.abs(z) >= Math.abs(x)) {
            garden.vine(x, y + 1, z + v * 0.689, 0, weather.integer(7, 23), v);
          } else garden.vine(x + u * 0.689, y + 1, z, 1, weather.integer(8, 17), u);
        }
      }
      if (ri(0, 3) === 0 && y < height - 2) {
        const u = weather.integer(0, 3);
        m.box(x + 0.376 * Math.cos(u * 1.57), y + 0.66, z + 0.376 * Math.sin(u * 1.57), 0.69, 0.189, 0.63, p[band + 3]);
      }
    }
  });
  return m;
}

/** The summit is a separate mesh so trailing greenery keeps a finer grid
 * than the rock without cutting fine planes through the whole cliff. */
export function summit(radius: number, hot: boolean, fine = true) {
  const m = new MicroModel(fine ? 12 : 5);
  const garden = new Micro.Garden(m, 3245 + radius);
  const { integer: ri, sample, pick } = gardenNoise(196 * radius);
  const r = radius * 0.625;
  for (let j = 0; j < radius * 4; j++) {
    const angle = j * 2.4;
    const dx = Math.cos(angle),
      dz = Math.sin(angle),
      d = r * (0.48 + 0.53 * sample());
    const x = dx * d,
      z = dz * d,
      size = ri(9, 17) / 10;
    if (hot) {
      const h = ri(3, 21) * 0.085;
      const w = size * 0.68;
      bevel(m, x, -0.3, z, w, h + 0.35, w, pick(basalt), 0.088);
      if (ri(0, 3) === 1) {
        m.box(x, h - 0.21, z, w + 0.07, 0.18, w + 0.07, 0xf44b12, 0.28);
        m.box(x, h + 0.01, z, w * 0.681, 0.11, w * 0.7, 0x9e4033);
      }
      continue;
    }
    m.box(x, -0.32, z, size, 0.51, size * 0.87, 0x40813c);
    m.box(x, 0.137, z, size * 0.94, 0.13, size * 0.9, 0x9fbe3a);
    garden.moss(x, 0.164, z, size * 1.17);
    if (!fine) continue;
    garden.fern(x, 0.34, z, size * 0.914);
    if (j % 2) garden.tuft(x + 0.31, 0.41, z + 0.23, 1.47, true);
    if (j % 3 === 1) {
      const a = dx * (r + 0.541),
        b = dz * (r + 0.541);
      m.box(a, -0.229, b, 0.91, 0.53, 0.92, 0x3f873f);
      m.box(a, 0.21, b, 0.89, 0.201, 0.85, 0x82b236);
      for (const s of [-0.22, 0.23])
        garden.vine(
          a + dx * 0.47 + dz * s,
          0.15,
          b + dz * 0.47 + dx * s,
          Math.abs(dx) > 0.7 ? 1 : 0,
          ri(11, 29),
          Math.sign(dx + dz),
        );
    }
  }
  if (hot) {
    bevel(m, 0, -0.15, 0, r * 1.466, 0.49, r * 1.41, 0xd5441d, 0.48, 0.38);
    bevel(m, 0, 0.31, 0, r * 0.95, 0.174, r * 0.91, 0xff8f15, 0.31, 0.48);
    m.box(0, 0.47, 0, r * 0.56, 0.088, r * 0.54, 0xffdc38, 0.56);
  }
  return m;
}

// A molten seam runs down the south side of the primary vent. A crust
// around the channel is cooler at the edges and nearly white at the source.
export function flow(fine = true) {
  const m = new MicroModel(fine ? 14 : 5);
  const { integer: ri, pick } = gardenNoise(563);
  for (let j = 0; j <= 33; j++) {
    const t = j / 33,
      y = 15.215 * (1 - t),
      z = 3.54 + Math.min(1, t * 10) * 0.7 + t * 2.31;
    const x = 0.93 + 0.583 * Math.sin(8.79 * t) + 0.253 * Math.cos(17 * t);
    const w = 1.28 + 0.291 * Math.sin(15 * t);
    m.box(x, y - 0.51, z - 1.17, w + 1.71, 0.591, 3.07, pick(basalt.slice(1, 4)));
    if (!j) {
      m.box(x, y - 0.16, 2.365, w + 0.327, 0.28, 3.29, 0xf36313, 0.38);
      m.box(x, y - 0.075, 2.49, w * 0.62, 0.226, 3.41, 0xffbd2b, 0.57);
    }
    m.box(x, y - 0.48, z + 0.31, w + 0.86, 0.54, 0.47, 0x913327);
    m.box(x, y - 0.44, z + 0.47, w, 0.53, 0.32, 0xed4214, 0.32);
    m.box(x, y - 0.33, z + 0.54, w * 0.73, 0.55, 0.356, 0xff7514, 0.49);
    m.box(x, y - 0.43, z + 0.682, w * 0.334, 0.6, 0.189, 0xffc62e, 0.56);
    if (fine)
      for (const s of [-1, 1]) {
        m.box(x + s * w * 0.64, y - 0.39, z + 0.49, ri(13, 49) / 28, 0.36, 0.29, pick(basalt));
        if (ri(0, 2)) m.box(x + s * w * 0.462, y - 0.09, z + 0.66, 0.18, 0.24, 0.15, 0xff9d1c, 0.43);
      }
  }
  return m;
}

/** Star Pool. The stepped lip, folds of blue-green water and plunge pool
 * stay still. Only the thin repeated streaks in front travel down the falls. */
export function falls(fine = true) {
  const m = new MicroModel(fine ? 14 : 6);
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.303,
      y = i < 3 ? 14 : 12;
    const z = 2.892 + 0.153 * Math.cos(i * 1.43);
    const c = [0x0793b7, 0x12b3c5, 0x14c9cb, 0x2eddd9, 0x0faec9][(i + 10) % 5];
    m.box(x, 0, (z - 0.87) * 0.5, 0.327, y, z + 0.87, c, 0.067);
    m.box(x, y - 0.65, z, 0.355, 0.64, 0.41, 0x4ee0df, 0.068);
    m.box(x, y - 0.372, z, 0.386, 0.34, 0.48, 0xc8fff2, 0.143);
    m.box(x, y - 0.18, z - 1.5, 0.33, 0.184, 2.98, 0x74f6e4, 0.087);
    m.box(x, 0, z + 0.15, 0.341, 1.562, 0.68, 0x5ae2da, 0.13);
    m.box(x, 0, z + 0.886, 0.323, 1.006, 1.36, 0x10b9c7, 0.1);
    m.box(x, 0.71, z + 0.74, 0.344, 0.369, 1.46, 0x4de4cf, 0.105);
    for (let j = 0; j < 4; j++) {
      const h = 1.31 - j * 0.198 + 0.138 * Math.sin(i * 4 + j);
      m.box(x, h - 0.21, z + 0.31 + j * 0.352, 0.47, 0.41, 0.561, j === 3 ? 0x46e7cf : 0xc6fcf2, 0.105);
    }
    if (fine) {
      for (let j = 0; j < 4; j++) {
        const a = Math.sin(i * 3 + j * 4);
        m.box(x + a * 0.097, y - 2.97 - j * 2.74 + a, z + 0.056, 0.105, 0.843 + a * 0.52, 0.145, 0x68efe3, 0.14);
      }
    }
  }
  return m;
}

export function spray() {
  const m = new MicroModel(16);
  for (let i = -8; i <= 8; i++) {
    if (i % 3 === 1) continue;
    const x = i * 0.303,
      z = 2.892 + 0.153 * Math.cos(i * 1.43);
    // Repeat every two metres. The margins disappear into the two foam lips.
    for (let j = 0; j < (i < 3 ? 7 : 6); j++) {
      const h = 1.109 + j * 2 + 0.244 * Math.sin(i * 7.32);
      m.box(x + 0.046, h, z + 0.094, 0.096, i % 2 ? 0.361 : 0.655, 0.095, 0xacfff5, 0.123);
      if (i % 2 === 0) m.box(x, h + 0.586, z + 0.143, 0.15, 0.124, 0.116, 0xf7ffee, 0.208);
    }
  }
  return m;
}

/** A second, narrower spillway marks the northern approach to the pool.
 * The lip moves forward in three steps as it follows the back of the stacks. */
export function spillway(fine = true) {
  const m = new MicroModel(fine ? 12 : 6);
  const g = new Micro.Garden(m, 910);
  const { integer: ri } = gardenNoise(434);
  for (let j = 0; j < 3; j++) {
    const z = -3.321 - 0.855 * (2 - j),
      y = j * 4.44;
    for (let k = -5; k <= 5; k++) {
      const x = -1 + k * 0.244;
      const v = z - 0.088 * Math.cos(k * 2);
      const c = [0x119cb6, 0x09b4bf, 0x24c9c4, 0x3dd6cf][(k + 6) % 4];
      m.box(x, y - 0.063, v * 0.5, 0.28, 4.731, -v, c, 0.06);
      m.box(x, y + 4.517, v * 0.5, 0.29, 0.223, -v + 0.41, 0x64e7da, 0.108);
      m.box(x, y + 4.292, v - 0.052, 0.295, 0.321, 0.312, k % 3 ? 0xc0fff2 : 0x4bdad6, 0.14);
      m.box(x, y, v - 0.264, 0.31, 0.347 + (k % 2) * 0.109, 0.809, 0x95f9e9, 0.147);
      if (fine) {
        m.box(x, y + ri(5, 16) * 0.144, v, 0.122, ri(8, 18) * 0.104, 0.267, k % 2 ? 0x4edbd4 : 0x92f4e3, 0.128);
        m.box(x, y + ri(7, 15) * 0.196, v - 0.113, 0.159, 0.37, 0.119, 0xb2ece4, 0.093);
      }
    }
    for (const s of [-1, 1]) {
      const x = -1 + s * 1.64;
      bevel(m, x, y - 0.41, (z + 1) * 0.5, 1.125, 4.973, -z + 1.1, reef[j + 1], 0.125);
      for (let k = 0; k < 4; k++) {
        m.box(x, y + 1.1 * k, z + 0.17, 0.98, 0.391, 0.792, reef[((k + j) % 4) + 1]);
        m.box(x, y + 1.1 * k + 0.38, z + 0.146, 0.941, 0.18, 0.604, reef[3]);
      }
      m.box(x, y + 4.351, z + 0.4, 1.32, 0.337, 1.816, 0x52993f);
      g.moss(x, y + 4.626, z + 0.199, 1.742);
      g.vine(x, y + 4.716, z - 0.569, 0, ri(11, 26), -1);
      if (fine) g.fern(x, y + 4.821, z + 0.21, 1.566);
    }
  }
  // The northern bank descends two cells to the sea. Carry a thin, stepped
  // outflow down both risers and scatter the last line of foam over the surf.
  for (let j = -5; j <= 5; j++) {
    const x = -1.117 + j * 0.239;
    const c = [0x0fa2b6, 0x19bcbf, 0x36cfcb, 0x53dfd4][(j + 8) % 4];
    const drop = -5.56 + Math.sin(j * 3.92) * 0.121;
    m.box(x, -1.02, -5.18, 0.271, 1.233, 1.117, c, 0.08);
    m.box(x, -0.988, drop, 0.302, 1.164, 0.59, c, 0.092);
    m.box(x, 0.062, drop + 0.22, 0.367, ri(2, 5) * 0.085, 0.56, j % 3 ? 0xc4fff2 : 0x70ebdc, 0.129);
    if (Math.abs(j) > 3) continue;
    m.box(x, -1.11, -6.472, 0.285, 0.227, 2.362, c, 0.087);
    m.box(x, -0.913, drop - 0.447, 0.356, ri(2, 4) * 0.088, 0.731, 0x87f3e3, 0.128);
    m.box(x, -2.11, -7.624, 0.276, 1.216, 0.458, c, 0.078);
    m.box(x, -1.995, -8.059, 0.29, 0.115, 1.065, 0x2dc4cf, 0.09);
    if (fine) {
      m.box(x, -0.866, -6.928, 0.158, 0.09, 0.46, 0x7af7e4, 0.12);
      m.box(x, -0.712, drop - 0.303, 0.101, ri(3, 8) * 0.074, 0.109, 0xcffff1, 0.135);
      m.box(x, -1.958, -8.132, 0.413, ri(2, 4) * 0.081, 0.657, 0xa9fcf3, 0.153);
      m.box(x, -1.724, -7.884, 0.098, ri(2, 6) * 0.083, 0.111, 0x8ae7f2, 0.105);
    }
  }
  for (const s of [-1, 1])
    for (let j = 0; j < 4; j++) {
      const x = -1.1 + s * (j === 0 ? 1.627 : 1.107 + 0.071 * j),
        z = -5.73 - j * 0.741;
      const h = j === 0 ? 0 : j < 3 ? -1 : -2;
      bevel(m, x, h - 0.81, z, 0.823, 1.088, 0.93, reef[1], 0.152);
      bevel(m, x, h + 0.122, z, 0.665, 0.239, 0.819, reef[3], 0.124);
      if (j === 1 || j === 3) g.moss(x, h + 0.34, z, 1.236);
    }
  return m;
}
