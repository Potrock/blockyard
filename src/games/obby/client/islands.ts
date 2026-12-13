import { Landmarks } from '@platform';
import { Micro, MicroModel } from '@platform/art';
import { course } from '../course';
import { wing } from './deck';

const { brass, cream, gold, navy, oak, red, steel, stone, teal, timber, turf, white, wood } = Micro.colors;

/** Use the very same cliff edge as the collision island, including its missing corners. */
export function garden(radius: number, grove: boolean, detailed = true) {
  const m = new MicroModel(16),
    plants = new Micro.Garden(m, 742 + radius);
  const { sample, pick, integer } = plants.noise;
  const understory = new Micro.Garden(m, 6289 + radius);
  const isle = Landmarks.island({ x: 0, y: 0, z: 0 }, radius);
  if (grove) {
    // Spread low patches across the larger lawns, leaving the actual rim exposed.
    const lawn = new Micro.Garden(m, 1052 + radius);
    for (let i = 0; i < radius * 3; i++) {
      const a = i * 2.4,
        d = (radius - 1.1) * (0.65 + 0.35 * lawn.noise.sample());
      const x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      m.box(x, 0, z, 0.94, 0.0625, 0.5625, lawn.noise.pick(turf));
      if (i % 4 === 0) lawn.moss(x, 0.0625, z, 0.86);
      else if (detailed) lawn.tuft(x, 0.0625, z, 1.23, i % 5 === 0);
    }
    // The roots break up the soil. Leave sunlit grass between the groups of ferns.
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.4,
        r = 1.34 + understory.noise.sample() * 1.17;
      const x = Math.cos(angle) * r,
        z = Math.sin(angle) * r;
      m.box(x, 0, z, 1.19, 0.0625, 0.81, understory.noise.pick([0x6c9633, 0x769c37, 0x86ad3c]));
      if (!detailed) m.box(x, 0, z, 0.75, 0.5, 0.75, 0x558635);
      else if (i % 3 === 1) understory.fern(x, 0, z, 1.11 + understory.noise.sample() * 0.61);
      else understory.moss(x, 0, z, 0.9 + understory.noise.sample() * 0.46);
    }
    if (detailed)
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4,
          r = 2.1 + sample() * Math.min(radius - 2.6, 1.9);
        const x = Math.cos(angle) * r,
          z = Math.sin(angle) * r;
        m.box(x, 0, z, 0.8, 0.0625, 0.56, pick(turf));
        plants.tuft(x, 0.0625, z, 1.55 + sample(), i % 2 === 0);
        m.box(x - 0.375, 0, z + 0.19, 0.25, 0.1875, 0.313, pick(stone));
        if (i % 2 === 1) understory.moss(x - 0.38, 0, z + 0.46, 0.87);
      }
  }
  for (let x = -radius; x <= radius; x++)
    for (let z = -radius; z <= radius; z++) {
      if (!isle.get(x, 0, z)) continue;
      const sx = Math.sign(x),
        sz = Math.sign(z);
      const side = !isle.get(x + sx, 0, z),
        front = !isle.get(x, 0, z + sz);
      if (!side && !front) continue;
      if (!detailed) {
        if (sample() > 0.8) continue;
        m.box(x, 0, z, 0.875, 0.188, 0.875, pick(turf));
        m.box(x, 0.188, z, 0.5, 0.25, 0.5, pick([0x6fa339, 0x4a8231, 0x87b235]));
        if (sample() < 0.48) m.box(x + (side ? sx * 0.5 : 0), -0.875, z + (side ? 0 : sz * 0.5), 0.313, 1, 0.313, 0x619331);
        continue;
      }
      if (sample() < 0.76) {
        const u = x + sample() * 0.38 - 0.19,
          v = z + sample() * 0.38 - 0.19;
        m.box(u, -0.125, v, 0.75, 0.25, 0.688, pick(turf));
        if (sample() < 0.67) plants.tuft(u, 0.125, v, 1.65 + sample() * 0.72, sample() < 0.68);
        else {
          m.box(u, 0.125, v, 0.5, 0.25, 0.44, pick(stone));
          m.box(u - 0.0625, 0.375, v, 0.25, 0.125, 0.25, pick(stone));
        }
      }
      const u = x + (side ? sx * 0.5 : 0),
        v = z + (side ? 0 : sz * 0.5);
      const roll = understory.noise.sample();
      if (roll < 0.29) understory.moss(u, 0, v, 0.81 + roll);
      else if (roll < 0.46) understory.fern(x - sx * 0.24, 0, z - sz * 0.24, 1.17);
      m.box(u, -0.86, v, side ? 0.313 : 0.8125, 0.625, side ? 0.8125 : 0.313, pick(stone));
      m.box(u, -0.3125, v, side ? 0.375 : 1, 0.34, side ? 1 : 0.375, pick(turf));
      if (sample() < 0.46)
        plants.vine(u + (side ? sx * 0.188 : 0), 0, v + (side ? 0 : sz * 0.188), side ? 1 : 0, integer(7, 23), side ? sx : sz);
    }
  return m;
}

/** The spiral climbs a square lighthouse. Hoops follow the six light bands in the tower. */
export function lighthouse() {
  const m = new MicroModel();
  const first = course.stages[7].spawn.y,
    top = course.stages[8].spawn.y + 2 - first;
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      m.box(1.5 * s, -4, 1.5 * t, 0.16, top + 4, 0.16, timber);
      m.box(1.5 * s, top, 1.5 * t, 0.19, 0.66, 0.19, steel);
    }
    for (let y = -1; y < top; y += 4) {
      for (const h of [y, y + 0.906]) {
        m.box(s * 1.5, h, 0, 0.28, 0.094, 3.28, brass);
        m.box(0, h, 1.5 * s, 3.28, 0.094, 0.28, brass);
      }
      // Recessed amber windows with projecting sills and a centre mullion.
      if (y + 3.25 > top) continue;
      m.box(s * 1.5, y + 1.81, 0, 0.16, 1.12, 0.78, navy);
      m.box(0, y + 1.81, s * 1.5, 0.78, 1.12, 0.16, navy);
      for (const i of [-1, 1])
        for (const j of [0, 1]) {
          m.box(s * 1.59, y + 1.94 + j * 0.46, i * 0.156, 0.06, 0.35, 0.218, 0xffc454, 0.23);
          m.box(i * 0.156, y + 1.94 + j * 0.46, s * 1.59, 0.218, 0.35, 0.06, 0xffc454, 0.23);
        }
      m.box(s * 1.56, y + 1.75, 0, 0.34, 0.12, 1.03, wood);
      m.box(0, y + 1.75, s * 1.56, 1.03, 0.12, 0.34, wood);
    }
    m.box(1.5 * s, top + 0.59, 0, 0.125, 0.094, 3.16, oak);
    m.box(0, top + 0.59, 1.5 * s, 3.16, 0.094, 0.125, oak);
  }
  m.box(0, top - 0.19, 0, 3.5, 0.25, 3.5, navy);
  m.box(0, top, 0, 2.38, 0.44, 2.38, teal);
  m.box(0, top + 0.375, 0, 2.5, 0.125, 2.5, gold);
  m.box(0, top + 0.5, 0, 1.81, 1.5, 1.81, 0xffb73b, 0.42);
  for (let i = 0; i < 3; i++) m.box(0, top + 0.69 + i * 0.44, 0, 2, 0.094, 2, cream, 0.26);
  for (const s of [-1, 1]) for (const t of [-1, 1]) m.box(0.99 * s, top + 0.44, 0.99 * t, 0.188, 1.56, 0.188, steel);
  for (let i = 0; i < 7; i++) {
    const w = 2.94 - i * 0.375;
    m.box(0, top + 2 + i * 0.19, 0, w, 0.19, w, i % 2 ? navy : teal);
  }
  m.box(0, top + 3.31, 0, 0.375, 0.31, 0.375, gold);
  return m;
}

/** A ribbon of chequers and an enamel medal, visible from the apex of the last flight. */
export function finish() {
  const m = new MicroModel();
  const plants = new Micro.Garden(m, 1057);
  for (let i = -5; i <= 5; i++) {
    for (let j = -4; j <= 4; j++) m.box(j, 0, i, 1, 1 / 32, 1, (i + j) % 2 ? 0x14617a : 0x135c74);
    for (const s of [-1, 1]) {
      m.box(s * 4.34, 1 / 32, i, 0.25, 1 / 32, 1, oak);
      m.box(s * 4.21, 1 / 32, i, 0.063, 1 / 32, 1, gold);
      if (Math.abs(i) < 5) {
        plants.tuft(s * 4.98, 0, i, 1.65, true);
        if (i % 2) plants.vine(s * 5.54, 0, i, 1, 11);
      }
    }
  }
  for (let i = -8; i <= 8; i++)
    for (let j = 0; j < 3; j++) m.box(i * 0.5, 1 / 32, -4.38 + j * 0.5, 0.5, 1 / 32, 0.5, (i + j) % 2 ? white : steel);
  for (let i = -12; i <= 12; i++) {
    const d = 2 * Math.round(Math.sqrt(12.5 ** 2 - i * i)) * 0.1875;
    m.box(i * 0.1875, 1 / 32, 0, 0.1875, 1 / 32, d, gold);
    if (Math.abs(i) <= 11)
      m.box(i * 0.1875, 2 / 32, 0, 0.1875, 1 / 32, 2 * Math.round(Math.sqrt(11.5 ** 2 - i * i)) * 0.1875, navy);
  }
  wing(m, 0, 3 / 32);
  for (const s of [-1, 1]) {
    m.box(0, 1 / 32, s * 5.36, 9.1, 1 / 32, 0.156, red);
    for (const t of [-1, 1]) {
      m.box(s * 5, 0, t * 5, 1, 0.9375, 1, navy);
      for (let j = 0; j < 4; j++) m.box(s * 5, j * 0.25, t * 5, 1.125, 0.094, 1.125, j % 2 ? brass : gold);
      m.box(s * 5, 0.9375, t * 5, 1.25, 0.0625, 1.25, steel);
    }
  }
  return m;
}
