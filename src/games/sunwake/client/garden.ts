import type { Blueprint } from '@platform';
import { islandMap, Micro, MicroModel, type Island } from '@platform/art';
import { palms, plan, shared } from '../shared';
import { bevel, face, gardenNoise } from './craft';
import { fan } from './gate';

// The coast map has one metre samples and no fine height noise. Apply the
// buildings in stamp order before planting. This keeps the landing, terraces
// and walkways clear, including where a pier extends over the water.
function gardenMap() {
  const map = islandMap(plan);
  const index = (x: number, z: number) => x - map.origin.x + (z - map.origin.z) * map.width;
  const positions = map.heights.map((h) => Math.ceil(h / 256));
  const top = Array.from(map.zones, (i) => map.palette[i].surface!.top);
  for (const b of shared.world!.structures as Blueprint[])
    b.forEach((x, y, z, id) => {
      if (y > 68 || id === 'air') return;
      const i = index(x, z);
      if (y + 1 >= positions[i]) {
        positions[i] = y + 1;
        top[i] = id;
      }
    });
  return { positions, top, index, neighbors: [map.width, 1, -map.width, -1] };
}
let beds: ReturnType<typeof gardenMap> | undefined;

// Shallow bands of dry and wet sand follow the exposed edges of the coast.
// Each run is broken up by small shelves, avoiding a stripe around the island.
function tideline(m: MicroModel, cell: number, x: number, y: number, z: number) {
  const { neighbors, positions } = beds!;
  for (let s = 0; s < 4; s++) {
    if (positions[cell + neighbors[s]] >= positions[cell]) continue;
    const f = face(m, s, x, z);
    const { integer: ri, sample } = gardenNoise(cell * 129 + s * 931);
    const h = y - 0.928;
    const reach = ri(2, 5) / 12;
    f(0, h - 0.093, 0.47 + reach * 0.39, 1, 0.165, reach + 0.107, 0xe4ac6e);
    if (ri(0, 7) > 1) {
      f(0, h + 0.041, 0.45 + reach * 0.313, 1, 0.16, reach + 0.069, 0xf0c183);
      f(0.14, h + 0.18, 0.533, ri(4, 8) / 12, 0.09, ri(2, 4) / 12, 0xf4cf8d);
    }
    if (sample() < 0.48) {
      const u = ri(-2, 2) / 12,
        v = ri(5, 8) / 12;
      f(u, y - 0.206, 0.505, v, 0.165, 0.121, 0xfad796);
      f(u + 0.098, y - 0.109, 0.487, v * 0.7, 0.084, 0.245, 0xffe2a8);
    }
    if (y === -1 && sample() < 0.28) {
      const x = ri(-3, 3) / 12;
      f(x, h + 0.133, 0.497 + reach, 0.395, 0.229, 0.365, 0xc99268);
      f(x, h + 0.325, 0.492 + reach, 0.255, 0.117, 0.288, 0xf3cb96);
      f(x - 0.275, h + 0.144, 0.571 + reach, 0.214, 0.173, 0.153, 0xf7dab2);
    }
  }
}

function tiPlant(m: MicroModel, x: number, y: number, z: number, s: number, phase: number, hot = false) {
  const leaf = hot
    ? [0x462943, 0x77384a, 0xab4946, 0xe76d3f, 0xffbe57]
    : phase < 3
      ? [0x114936, 0x19643f, 0x238348, 0x48a941, 0x94c638]
      : [0x0e5148, 0x117252, 0x248e59, 0x50b254, 0xa1ce43];
  for (let j = 0; j < 8; j++) {
    const a = phase + j * 2.4,
      u = s * Math.cos(a),
      v = s * Math.sin(a);
    const tall = j > 4;
    const h = s * (tall ? 0.24 : 0.156) * (1 + 0.17 * Math.sin(j));
    const r = tall ? 0.105 : 0.197;
    for (let k = 0; k < 5; k++) {
      const w = s * [0.308, 0.37, 0.394, 0.275, 0.164][k];
      const t = r * (k + (tall ? 0.25 : 0.69)),
        dy = h * (tall || k < 3 ? k : 2.4);
      m.box(x + u * t, y + dy, z + v * t, w, h + 0.142 * s, w, leaf[k]);
    }
  }
}

function bloom(m: MicroModel, x: number, y: number, z: number, s: number, c: number) {
  m.box(x, y, z, 0.105, s, 0.104, 0x366e30);
  m.box(x - 0.116, y + s * 0.61, z, 0.28, 0.131, 0.15, 0x65a338);
  m.box(x + 0.116, y + s * 0.737, z, 0.25, 0.175, 0.19, 0x82b238);
  m.box(x, y + s, z, 0.49, 0.149, 0.229, c);
  m.box(x, y + s, z, 0.203, 0.183, 0.426, c);
  m.box(x, y + s + 0.081, z + 0.048, 0.184, 0.182, 0.18, 0xffc330);
  m.box(x, y + s - 0.096, z + 0.035, 0.304, 0.108, 0.222, c);
}

function stones(m: MicroModel, x: number, y: number, z: number, s: number, hot: boolean, fine: boolean) {
  const c = hot ? [0x353044, 0x514458, 0x76555c] : [0xb47855, 0xd99d6d, 0xf8bf8b];
  for (let i = 0; i < (fine ? 4 : 2); i++) {
    const u = x + Math.cos(i * 2.4) * s * 0.272,
      v = z + Math.sin(i * 2.4) * s * 0.236;
    const r = (0.671 - 0.1 * i) * s;
    bevel(m, u, y - 0.082, v, r, r * 0.49 + 0.1, r * 0.75, c[0], r * 0.151);
    bevel(m, u, y + r * 0.39, v, r * 0.84, r * 0.25, r * 0.697, c[(i % 2) + 1], r * 0.117);
    if (hot && i === 1) m.box(u, y + r * 0.46, v, r * 0.94, 0.097, r * 0.768, 0xf35a22, 0.39);
  }
}

export function ground(i: Island, u: number, v: number, fine = true) {
  const { positions, top, index } = (beds ??= gardenMap());
  const seed = i.index * 1057 + u * 724 + v * 121 + 239;
  const { integer: ri, sample, pick } = gardenNoise(seed);
  const extras = gardenNoise(seed + 304);
  const m = new MicroModel(fine ? 12 : 6);
  const g = new Micro.Garden(m, seed + 55);
  const trees = palms.filter((a) => Math.abs(a.x - i.x) < i.radius + 1 && Math.abs(a.z - i.z) < i.radius + 1);
  const protectedAreas = [i.cache, i.fruit, i.timber, i.landing, i.beacon];
  const n = i.radius + 5;
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      const x = u < 0 ? -1 - a : a,
        z = v < 0 ? -1 - b : b;
      const cell = index(i.x + x, i.z + z);
      const id = top[cell],
        y = positions[cell] - 65;
      if (y > 3 || y < -4 || (id !== 'island_turf' && id !== 'plum_rock' && id !== 'shell_sand')) continue;
      const wx = i.x + x + 0.5,
        wz = i.z + z + 0.5;
      if (i.kind === 'lagoon' && z <= -13 && Math.abs(x + 1) <= 2) continue;
      if (fine && y >= -1 && id === 'shell_sand') tideline(m, cell, x, y, z);
      if (protectedAreas.some((p) => (p.x - wx) ** 2 + (p.z - wz) ** 2 < 2.75)) continue;
      if (Math.abs(wx - i.cache.x) <= 1 && wz >= i.cache.z && wz < i.cache.z + 4) continue;
      if (Math.abs(x) <= 2 && z > -3) continue;
      const under = trees.some((p) => (p.x - wx) ** 2 + (p.z - wz) ** 2 < 5.2);
      const hot = id === 'plum_rock',
        beach = id === 'shell_sand';
      const sx = x + ri(-2, 2) * 0.1,
        sz = z + ri(-2, 2) * 0.1;
      const phase = sample() * Math.PI * 2;
      const size = ri(7, 13) / 10;
      const type = sample();
      const patch = Math.sin(x * 0.741 + i.phase) * Math.cos(z * 0.652) + 0.52 * Math.sin(z * 1.07 + x * 0.226);
      if (y < -1) {
        if (!fine || type > 0.066 || patch < 0.13) continue;
        stones(m, sx, y, sz, 1.1 * size, false, true);
        if (type < 0.037) fan(m, sx, y + 0.19, sz, size * 1.31, x * 324 - z * 11);
        else g.fern(sx, y + 0.19, sz, 1.44 * size);
        continue;
      }
      if (beach && !under && i.kind !== 'lagoon') {
        if (type < 0.048) stones(m, sx, y, sz, size, false, fine);
        else if (fine && type < 0.16) {
          const c = type > 0.12 ? 0xff9152 : 0xffefc5;
          m.box(sx, y, sz, 0.235, 0.109, 0.133, c);
          m.box(sx + 0.055, y, sz, 0.11, 0.149, 0.264, c);
          m.box(sx - 0.074, y, sz, 0.131, 0.101, 0.205, c);
        }
        continue;
      }
      if (hot) {
        if (type < 0.106 && patch > -0.25) stones(m, sx, y, sz, size, true, fine);
        else if (type < 0.178 && patch > 0.43) tiPlant(m, sx, y, sz, size * 0.89, phase, true);
        else if (type < 0.5 && under) g.fern(sx, y, sz, size * 1.29);
        else if (fine && type > 0.86) {
          m.box(sx, y, sz, 0.464, 0.12, 0.273, 0x40384c);
          m.box(sx + 0.193, y, sz + 0.151, 0.315, 0.093, 0.224, 0x655161);
        }
        continue;
      }
      // A dense edge close to trunks, more open swathes of grass between beds.
      if (type > (under ? 0.891 : patch > 0.55 ? 0.51 : patch > 0 ? 0.245 : 0.091)) continue;
      if ((under && type > 0.52) || (!under && type < 0.038)) {
        const c = i.kind === 'lagoon' ? 0xf75069 : pick([0xff572b, 0xf44940, 0xff9c22, 0xfff3b6]);
        tiPlant(m, sx, y, sz, size, phase);
        if (fine) {
          g.moss(sx + 0.328, y, sz + 0.206, 0.92 * size);
          if (patch > 0 || under) {
            bloom(m, sx - 0.161, y, sz + 0.21, 1.06 * size, c);
            bloom(m, sx + 0.307, y, sz + 0.106, 0.872 * size, c);
          }
        }
      } else if (type < 0.085 || under) {
        g.moss(sx, y, sz, 1.48 * size);
        if (fine) {
          g.fern(sx, y + 0.17, sz, size * 1.38);
          g.tuft(sx - 0.28, y, sz - 0.344, size * 1.18, true);
        }
      } else if (fine) {
        const size2 = extras.integer(9, 16) / 10;
        g.tuft(sx, y, sz, size2, extras.integer(0, 3) === 0);
        if (patch > 0.29) g.tuft(sx + 0.33, y, sz + 0.32, size2 * 0.91);
      }
    }
  return m;
}
