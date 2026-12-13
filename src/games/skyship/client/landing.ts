import { Micro, MicroModel } from '@platform/art';
import { ground, grove, HOME, ISLES, type Isle } from '../world';

const { navy, steel, teal, gold, brass, oak, timber, bark, cream, red, gardenNoise } = Micro.colors;
const spruce = 0x623622,
  lemon = 0xffc656;
const side = [-1, 1];

/** The walkable planks lie in x[-6, 9], z[-1, 2]. The lanterns frame the
 * opening in the ship. Keep the ropes outside that three metre clear span. */
export function landing() {
  const m = new MicroModel(16);
  const { pick, sample } = gardenNoise(433);
  const wood = [0xc58145, 0xc78a4f, 0xd89553, 0xd08a49, 0xe4a059];
  m.box(1.5, -1.125, 0.5, 15, 1.155, 3.125, spruce);
  for (let i = 0; i < 30; i++) {
    const x = -5.75 + i * 0.5;
    m.box(x, 0, 0.5, 0.4375, 0.0625, 3, pick(wood));
    for (const s of side) {
      m.box(x, 0, 0.5 + s * 1.125, 0.0625, 0.0625, 0.0625, timber);
      if (i % 3) m.box(x + 0.125, 0, 0.5 + s * 0.67, 0.0625, 0.0625, 0.1875 + sample() * 0.5, pick(wood));
    }
  }
  for (const s of side) {
    const z = 0.5 + s * 1.625;
    m.box(1.5, -1.0625, z, 15, 0.75, 0.375, navy);
    for (const y of [-1.0625, -0.375]) m.box(1.5, y, z, 15, 0.125, 0.5, brass);
    m.box(1.5, -0.25, z, 15, 0.375, 0.375, timber);
    m.box(1.5, 0.0625, z, 15, 0.125, 0.4375, oak);
    m.box(1.5, 0, 0.5 + s * 1.375, 15, 0.0625, 0.125, teal);
    // Brace the overhang back to the piles.
    for (const x of [0.5, 4.5, 8.5]) {
      m.box(x, -3.625, z - s * 0.625, 1.125, 2.5, 1.125, spruce);
      m.box(x, -3.75, z - s * 0.625, 1.25, 0.25, 1.25, steel);
      m.box(x, -3.5, z - s * 0.625, 1.25, 0.125, 1.25, gold);
      m.line(x - 0.375, -2.875, z - s * 0.45, x - 2.25, -1.2, z - s * 0.45, 0.375, timber);
    }
    for (const x of [-3.5, -0.5, 2.5, 5.5]) {
      m.box(x, -1.375, z, 0.5, 2.5, 0.5, timber);
      m.box(x, -0.75, z, 0.625, 0.3125, 0.625, teal);
      m.box(x, -0.625, z, 0.625, 0.125, 0.625, gold);
      m.box(x, 0.375, z, 0.625, 0.25, 0.625, navy);
      m.box(x, 0.9375, z, 0.625, 0.25, 0.625, navy);
      m.box(x, 1, z, 0.6875, 0.0625, 0.6875, gold);
      m.box(x, 1.1875, z, 0.5, 0.0625, 0.5, lemon);
      for (const a of side) m.box(x + 0.3125 * a, 1.0625, z, 0.1875, 0.125, 0.25, steel);
      for (let i = 0; i < 18; i++) {
        const t = i / 18;
        const ropeZ = z + (x === 5.5 ? s * t * 0.375 : 0),
          y = 0.9375 - 0.3 * Math.sin(Math.PI * t);
        m.box(x + 3 * t, y, ropeZ, 0.25, 0.125, 0.125, 0xffd899);
        if (i % 3 === 0 && i > 1 && i < 17) {
          const color = [red, teal, cream, navy, lemon][i / 3 - 1];
          m.box(x + 3 * t, y - 0.25, ropeZ, 0.3125, 0.25, 0.0625, color);
          m.box(x + 3 * t, y - 0.375, ropeZ, 0.1875, 0.125, 0.0625, color);
        }
      }
    }
    const u = 0.5 + s * 2;
    m.box(8.5, -1.125, u, 1.125, 1.375, 1.125, navy);
    m.box(8.5, -0.5, u, 1.25, 0.125, 1.25, gold);
    m.box(8.5, 0.125, u, 1.25, 0.1875, 1.25, steel);
    m.box(8.5, 0.3125, u, 1.125, 0.625, 1.125, 0xffdb6c, 0.73);
    m.box(8.5, 0.375, u, 1.125, 0.4375, 1.125, 0xfff3bd, 0.84);
    for (const a of side) for (const b of side) m.box(8.5 + a * 0.5, 0.3125, u + b * 0.5, 0.25, 0.625, 0.25, brass);
    m.box(8.5, 0.875, u, 1.25, 0.125, 1.25, navy);
    m.box(8.5, 1, u, 1.375, 0.125, 1.375, gold);
    m.box(8.5, 1.125, u, 1.125, 0.125, 1.125, teal);
    m.box(8.5, 1.25, u, 0.875, 0.125, 0.875, steel);
    m.box(8.5, 1.375, u, 0.375, 0.125, 0.375, gold);
    // Painted chevrons on the approach.
    for (const x of [1.45, 2.12, 5.5, 6.17])
      for (let j = 0; j < 5; j++) m.box(x - 0.0625 * j, 0, 0.5 + s * j * 0.12, 0.25, 0.0625, 0.1875, x > 4 ? cream : navy);
  }
  return m;
}

const rocks = [0x534856, 0x645361, 0x685a67, 0x72636d, 0x897782, 0xb28c77];
const turf = [0x88ac37, 0x89b63a, 0x96be41, 0xa8c54a, 0x7bab40, 0x96be45];
const lanes = [0xe7bc75, 0xeac887, 0xf1cc8b, 0xd7ad67];
/** Paint the columns from the actual island generator. No separate hand-drawn
 * outline to drift away from where a player can land. */
export function garden(isle: Isle, detailed = true) {
  const m = new MicroModel(8);
  const seed = 48 + ISLES.indexOf(isle);
  const { pick, integer, sample } = gardenNoise(seed);
  const extra = gardenNoise(seed + 11);
  const plants = new Micro.Garden(m, seed + 3);
  const grid = new Map<number, number>();
  ground(isle, (x, z, depth) => grid.set((x - isle.at.x) * 64 + z - isle.at.z, depth + 1));
  ground(isle, (cx, cz, down) => {
    const i = cx - isle.at.x,
      j = cz - isle.at.z,
      k = i * 64 + j,
      x = i + 0.5,
      z = j + 0.5;
    const faces = [64, 1, -64, -1].map((d) => grid.get(k + d) ?? 0);
    const edge = Math.min(...faces);
    // A skirt of warm strata, darker as the rock tapers into the mist.
    const height = down + 1;
    if (edge < height) {
      const lo = -height - integer(2, 5) * 0.125;
      m.box(x, lo, z, 1.25, -lo - 0.25, 1.25, pick(rocks.slice(0, 3)));
      m.box(x, -height * 0.63, z, 1.25, height * 0.63 - 0.25, 1.25, pick(rocks.slice(2, 5)));
      m.box(x, -2.5, z, 1.25, 2.25, 1.25, pick([0x946247, 0xac7348, 0xa86139]));
      if (edge === 0 && sample() < 0.48) {
        m.box(x, lo - 1.15, z, 0.875, 1.375, 0.875, rocks[0]);
        m.box(x, lo - 1.75, z, 0.5, 0.625, 0.5, pick([0x28586d, 0x267376]));
        m.box(x, lo - 1.5, z, 0.625, 0.25, 0.625, 0x47ead4, 0.38);
      }
    }
    const path = isle === HOME ? i >= -2 && Math.abs(j) <= 1 : (i === 0 || j === 0) && edge > 0;
    const grass = pick(turf);
    if (!edge) {
      m.box(x, -0.625, z, 1.375, 0.5, 1.375, 0x557432);
      m.box(x, -0.375, z, 1.375, 0.375, 1.375, grass);
    }
    m.box(x, -0.25, z, 1, 0.25, 1, path ? pick(lanes) : grass);
    if (!detailed) return;
    if (path) {
      if (extra.sample() < 0.48) m.box(x + 0.125, -0.125, z - 0.0625, 0.5, 0.125, 0.25, 0xffdfa0);
    } else if ((isle === HOME || Math.hypot(i, j) > 3) && extra.sample() < 0.19) {
      plants.tuft(x, 0, z, 1.5, extra.sample() < 0.54);
    }
    if (edge) return;
    const f = faces.indexOf(0),
      dx = [1, 0, -1, 0][f],
      dz = [0, 1, 0, -1][f];
    if (extra.sample() < 0.4) plants.vine(x + 0.75 * dx, -0.25, z + 0.75 * dz, dx ? 1 : 0, extra.integer(8, 23), dx || dz);
    if (extra.sample() < 0.32) plants.fern(x, 0, z, 1.5);
  });
  for (const t of grove(isle)) {
    const x = t.x - isle.at.x,
      z = t.z - isle.at.z;
    m.box(x, 0, z, 1.125, 2, 1.125, bark);
    m.box(x, 0, z, 1.375, 0.375, 1.375, spruce);
    for (const s of side) {
      m.box(x + s * 0.625, 0.125, z, 0.25, 0.875, 0.375, timber);
      m.box(x, 0.125, z + s * 0.625, 0.25, 0.875, 0.375, timber);
    }
    if (detailed) plants.moss(x + 0.45, 0.125, z + 0.37, 2);
  }
  return m;
}
