import { MicroModel } from './model';
import { bark, gardenNoise } from './palette';

// Each crown has a cool interior, a middle colour and a few warm ends catching the sun.
// The colours follow the branches, so a cluster still reads as a mass at a distance.
const foliage = {
  spring: [0x124535, 0x155939, 0x216934, 0x34783a, 0x468c34, 0x60a131, 0x77b238, 0x92c442, 0xb6d557, 0xd5e578],
  maple: [0x66312d, 0x833229, 0xa43e22, 0xc74c1b, 0xd95f1f, 0xf07722, 0xf8922b, 0xffac39, 0xffc653, 0xffdc75],
  blossom: [0x713245, 0x943c54, 0xb94d62, 0xd35e71, 0xe8747e, 0xf38685, 0xff9f91, 0xffb5a4, 0xffd1be, 0xffead4],
  pine: [0x103738, 0x12433e, 0x125443, 0x14674f, 0x1c7650, 0x328950, 0x4d9855, 0x6cab58, 0x8abd5d, 0xb2d679],
};
type Species = keyof typeof foliage;
type Bough = [x: number, y: number, z: number, radius: number, depth: number];
const forks: Record<Exclude<Species, 'pine'>, Bough[]> = {
  spring: [
    [-36, 57, 8, 24, 19],
    [5, 61, -34, 23, 20],
    [33, 66, 16, 25, 21],
    [-8, 76, 31, 24, 19],
    [-26, 82, -12, 25, 23],
    [24, 87, -14, 25, 22],
    [8, 94, 12, 23, 21],
    [-7, 105, -2, 23, 22],
  ],
  maple: [
    [-25, 57, -19, 23, 21],
    [23, 62, 20, 23, 24],
    [-25, 70, 18, 26, 20],
    [24, 80, -16, 24, 20],
    [0, 80, -28, 20, 21],
    [1, 88, 18, 25, 21],
    [-16, 97, -5, 22, 22],
    [10, 105, 0, 20, 17],
    [0, 113, -2, 13, 14],
  ],
  blossom: [
    [-40, 55, 8, 24, 19],
    [30, 59, -24, 28, 20],
    [32, 67, 20, 23, 19],
    [-26, 76, -19, 28, 24],
    [-4, 79, 30, 29, 20],
    [17, 87, -11, 29, 25],
    [-18, 96, 6, 26, 22],
    [4, 102, 1, 23, 21],
  ],
};

/** A tree is authored in whole 1/32 m cells. Both distances share every fork and crown.
 * Extra growth has its own random stream so it never moves the silhouette at a swap. */
export function tree(season: Species = 'spring', detailed = true) {
  const m = new MicroModel();
  const pine = season === 'pine',
    blossom = season === 'blossom';
  const seed = { spring: 6544, blossom: 461, maple: 227, pine: 937 }[season];
  const { integer: ri, sample } = gardenNoise(seed);
  const { integer: extra, pick } = gardenNoise(seed + 311);
  const { integer: bud } = gardenNoise(seed + 443);
  const paint = foliage[season];
  const leaf = (i: number) => paint[Math.max(0, Math.min(9, i))];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, rgb: number) =>
    m.box(x / 32, y / 32, z / 32, w / 32, h / 32, d / 32, rgb);
  const limb = (x: number, y: number, z: number, a: number, b: number, c: number, t: number, color: number) =>
    m.line(x / 32, y / 32, z / 32, a / 32, b / 32, c / 32, t / 32, color);

  // Tapered trunk with a slight twist and strips of split bark on all four faces.
  const wood = [0x4c3028, bark, 0x78452b, 0x915132, 0xad6d3f];
  const stem = (x: number, y: number, z: number, h: number, w: number) => {
    box(x, y, z, w, h, w - 4, wood[1]);
    box(x, y, z, w - 4, h, w, wood[2]);
    if (!detailed) return;
    for (const side of [-1, 1])
      for (let i = -w / 2 + 3; i <= w / 2 - 3; i += 3) {
        const offset = (side * (w - 1)) / 2;
        const a = extra(0, Math.floor(h / 3)),
          b = extra(0, Math.floor(h / 3));
        box(x + offset, y + a, z + i, 3, h - a, extra(2, 4), pick(wood));
        box(x + i, y + b, z + offset, extra(2, 4), h - b, 3, pick(wood));
        box(x + offset + side, y + a, z + i, 2, extra(3, 8), 1, wood[3]);
        box(x + i, y + b, z + offset + side, 1, extra(3, 8), 2, wood[1]);
      }
  };
  stem(0, 0, 0, 22, 16);
  stem(pine ? 0 : 2, 19, -1, 20, 14);
  stem(pine ? 0 : -1, 36, 0, 28, 12);
  stem(1, 62, 0, 23, 10);
  box(0, 84, 0, 7, pine ? 36 : 20, 7, wood[2]);
  for (let k = 0; k < 7; k++) {
    const angle = (k * 2 * Math.PI) / 7 + 0.09;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let j = 0; j < 5; j++) {
      const d = 7 + j * 4,
        h = [16, 10, 6, 4, 2][j] + ri(0, 2);
      const x = Math.round(cos * d),
        z = Math.round(sin * d);
      box(x, 0, z, 9 - j, h, 9 - j, wood[(j % 2) + 1]);
      if (!detailed) continue;
      box(x, h - 1, z, 7 - j, 2, 7 - j, j >= 2 && k % 2 ? 0x537b2b : wood[3]);
      box(x + Math.round(sin * 3), 0, z - Math.round(cos * 3), 3, h - 2, 3, wood[extra(0, 2)]);
      if (j > 2) box(x + extra(-3, 3), 0, z + extra(-3, 3), 5, extra(2, 5), 5, foliage.spring[extra(2, 4)]);
    }
  }

  // A little hanging shoot. Its alternating leaf pairs break the underside of the crown.
  function shoot(x: number, y: number, z: number, light: number, u: number, v: number) {
    const n = extra(2, 5);
    for (let j = 0; j < n; j++) {
      const side = j % 2 ? 1 : -1;
      box(x, y - 3 * j - 3, z, 2, 5, 2, leaf(light - 2));
      box(x + side * v * 2 + u, y - 3 * j - 3, z + side * u * 2 + v, 4, 3, 4, leaf(light + (j % 2)));
      box(x + side * v * 2 + u, y - 3 * j - 4, z + side * u * 2 + v, 2, 2, 2, leaf(light + 2));
      x += u;
      z += v;
    }
  }

  // An interlocking cluster with a shaded heart, a stepped cap, and leaf sprays
  // sticking out from its shoulders. Leave light and air between the smaller shoots.
  function cluster(x: number, y: number, z: number, r: number, d: number, h: number, light: number) {
    box(x, y - h + 4, z, 2 * r, 2 * h - 6, 2 * d - 7, leaf(light - 1));
    box(x, y - h + 4, z, 2 * r - 7, 2 * h - 6, 2 * d, leaf(light));
    box(x, y - h + 1, z, 2 * r - 5, 6, 2 * d - 6, leaf(light - 2));
    box(x, y + h - 3, z, 2 * r - 4, 5, 2 * d - 5, leaf(light + 1));
    box(x - 1, y + h + 2, z + 1, r + 2, 3, d, leaf(light + 2));
    if (!detailed) return;
    box(x, y - h, z, r + 2, 4, d, leaf(light - 3));
    // A spray rises out of each shoulder and extends outwards in shorter steps.
    for (let k = 0; k < 4; k++) {
      const u = [1, 0, -1, 0][k],
        v = [0, 1, 0, -1][k];
      const side = extra(0, 1) ? 1 : -1;
      const ax = x + u * (r - 1) + v * side * (d - 5),
        az = z + v * (d - 1) + u * side * (r - 5);
      const start = y + extra(-h + 3, 1),
        tone = light + extra(-1, 1);
      box(ax, start, az, 7, 6, 7, leaf(tone));
      box(ax + 3 * u, start + 3, az + 3 * v, 5, 4, 5, leaf(tone + 1));
      box(ax + 4 * u + v, start + 7, az + 4 * v + u, 4, 2, 4, leaf(tone + 2));
      // Break up the darker underside with smaller overlapping, offset leaflets.
      const bx = x + u * (r - 3) - v * side * extra(1, d - 4),
        bz = z + v * (d - 3) - u * side * extra(1, r - 4);
      const low = y - h + extra(-3, 1);
      box(bx, low, bz, 8, 9, 8, leaf(tone - 1));
      box(bx + u * 4, low + 2, bz + v * 4, 5, 6, 5, leaf(tone));
      box(bx + u * 4 + v * 2, low + 8, bz + v * 4 + u * 2, 4, 3, 4, leaf(tone + 2));
      box(bx - u * 3, low - 3, bz - v * 3, 6, 4, 6, leaf(tone - 2));
      if (pine) {
        box(bx + u * 6, low + 1, bz + v * 6, 4, 4, 4, leaf(tone + 1));
        box(bx + u * 9, low + 1, bz + v * 9, 3, 3, 3, leaf(tone + 3));
      } else if (extra(0, 4) === 0) shoot(bx + u * 4, low + 4, bz + v * 4, tone, u, v);
      // At an exposed edge let the twig turn upward, ending in three small leaves.
      if (!pine && u * x + v * z > 14) {
        const a = ax + u * 5,
          b = az + v * 5,
          c = start + 5;
        box(a, c, b, 3, 3, 3, leaf(tone));
        box(a + u * 2, c + 2, b + v * 2, 3, 2, 3, leaf(tone + 1));
        box(a + u * 4, c + 3, b + v * 4, 3, 3, 3, leaf(tone + 2));
        for (const s of [-1, 1]) {
          const l = s * bud(2, 3),
            rise = bud(1, 4);
          box(a + u * 3 + v * l, c + rise, b + v * 3 + u * l, 3, 3, 3, leaf(tone + bud(0, 2)));
          if (blossom || bud(0, 1))
            box(a + u * 3 + v * l, c + rise + 3, b + v * 3 + u * l, 2, 2, 2, leaf(blossom ? 9 : tone + 3));
        }
      }
    }
    // Small coherent areas of new growth, clustered instead of individual bright pixels.
    for (let j = 0; j < 4; j++) {
      const a = x + (j < 2 ? -1 : 1) * extra(2, r - 3),
        b = z + (j % 2 ? -1 : 1) * extra(2, d - 3);
      const t = light + extra(0, 2),
        level = y + h + extra(-2, 0);
      box(a, level, b, extra(5, 8), 5, extra(5, 8), leaf(t));
      box(a + 1, level + 5, b - 1, 4, extra(2, 4), 4, leaf(t + 1));
      box(a - 3, level + 4, b + 2, 4, 3, 3, leaf(t + 2));
      if (blossom && extra(0, 3) === 0) {
        box(a + 1, level + 7, b, 5, 2, 2, leaf(9));
        box(a + 1, level + 7, b, 2, 2, 5, leaf(9));
        box(a + 1, level + 9, b, 2, 1, 2, 0xffca89);
      }
    }
  }
  if (pine) {
    // Whorls of swept spruce branches. Each bough thins towards its raised tip.
    for (let level = 0; level < 6; level++) {
      const y = 48 + level * 14,
        length = 43 - level * 6,
        count = 9 - level;
      for (let i = 0; i < count; i++) {
        const angle = level * 2.4 + (i * 2 * Math.PI) / count;
        const u = Math.cos(angle),
          v = Math.sin(angle),
          r = length + ri(-4, 3);
        const a = y + ri(-4, 2),
          light = 3 + Math.floor(level / 2) + ri(0, 1);
        const x = Math.round(u * r),
          z = Math.round(v * r);
        limb(0, a + 3, 0, x, a - 6, z, 4, wood[2]);
        cluster(Math.round(x * 0.51), a + 5, Math.round(z * 0.51), 12, 12, 7, light);
        cluster(x, a - 3, z, 9, 8, 6, light + 1);
      }
    }
    cluster(0, 126, 0, 9, 9, 8, 6);
    box(0, 129, 0, 8, 11, 8, leaf(6));
    box(-1, 138, 0, 5, 6, 5, leaf(7));
    box(-1, 144, 0, 3, 3, 3, leaf(8));
  } else
    for (const [x, y, z, r, d] of forks[season]) {
      // Slightly crooked forks are visible from below and through bays in the canopy.
      const a = Math.round(x * 0.53),
        b = Math.round(z * 0.53);
      limb(0, y - 26, 0, a, y - 18, b, 8, wood[1]);
      limb(a, y - 18, b, x, y - 6, z, 6, wood[2]);
      limb(x, y - 6, z, x, y + 3, z, 4, wood[3]);
      const light = 3 + Math.round((y - 53) / 19),
        phase = sample() * Math.PI;
      cluster(x, y + 5, z, Math.round(r * 0.53), Math.round(d * 0.53), 8, light);
      const count = r < 21 ? 5 : 6;
      for (let i = 0; i < count; i++) {
        const angle = phase + (i * Math.PI * 2) / count;
        const u = x + Math.round(Math.cos(angle) * r * 0.72),
          v = z + Math.round(Math.sin(angle) * d * 0.72);
        const cy = y + ri(-6, 5),
          size = ri(7, 11);
        if (detailed) {
          limb(x, y - 11, z, u, cy - 2, v, 3, wood[2]);
          limb((x + u) / 2, y - 7, (z + v) / 2, u + 3, cy - 5, v + 4, 2, wood[3]);
        }
        cluster(u, cy, v, size, ri(7, 10), ri(5, 8), light + ri(-1, 0));
      }
    }
  return m;
}
