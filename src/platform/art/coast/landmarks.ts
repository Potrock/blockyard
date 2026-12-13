import { Blueprint, type Vec3 } from '@platform';
import type { Island } from './chart';
import { coastHouse } from './town';

/** Palm in solid world blocks. The bend changes the silhouette without a new mesh type. */
export function coastPalm(at: Vec3, bend = 1, height = 9) {
  const h = Math.max(5, Math.min(14, Math.round(height)));
  const s = Math.sign(bend);
  const b = Blueprint.centered(0, 0, 11, -2, h + 4);
  for (let i = -2; i < h; ++i) {
    const x = i < 2 ? 0 : i < h - 3 ? s : s * 2;
    b.set(x, i, 0, 'palm_bark');
    if (i === 2 || i === h - 3) b.set(x - s, i, 0, 'palm_bark');
  }
  const crown = 2 * s;
  for (let j = 0; j < 8; j++) {
    const angle = j * Math.PI / 4 + (h % 3) * 0.16;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const above = !!(j % 2);
    const length = above ? 4 : h < 8 ? 4 : 5;
    for (let k = 0; k <= length; k++) {
      const x = crown + Math.round(dx * k), z = Math.round(dz * k);
      const y = h + (above ? 1 : 0) + Math.round(Math.sin(k * Math.PI / length) - k * k * 2.1 / (length * length));
      b.set(x, y, z, k < 2 ? 'palm_shade' : above ? 'bud' : 'frond');
      if (k < length) {
        b.set(x, y - 1, z, 'palm_shade');
        if (k > 0) b.set(x - Math.round(dz), y - 1, z + Math.round(dx), k % 2 ? 'palm_shade' : 'frond');
      }
      if (k === length) b.set(x, y - 1, z, 'frond');
    }
    if (above) b.set(crown + Math.round(dx), h - 2, Math.round(dz), j === 3 ? 'mango' : 'cedar');
  }
  b.set(crown, h + 2, 0, 'frond').set(crown + s, h + 2, 0, 'bud');
  return b.moved(at);
}

/** Wind-carved stone with strata. The ground contact stays wider than the cap. */
export function seaStack(at: Vec3, height = 12, radius = 4, lava = false) {
  const h = Math.max(3, Math.min(34, Math.round(height))), r = Math.max(2, Math.min(9, Math.round(radius)));
  const b = Blueprint.centered(0, 0, r + 3, -8, h + 3);
  for (let y = -8; y < h; y++) {
    const tilt = Math.floor(Math.max(0, y) * 2 / h);
    const width = r * (1 - 0.38 * Math.max(0, y) / h) + (y === h - 2 ? 0.6 : 0);
    b.columns(tilt, 0, width + 1, (x, z, d) => {
      const hash = Math.abs(13 * x + 17 * z + z * x);
      if (d > width + (hash % 5 - 2) * 0.23) return;
      const vein = (y + 73 + Math.floor(x / 3)) % 7;
      let block = lava ? 'plum_rock' : 'reef_rock';
      if (vein === 4) block = lava ? 'reef_rock' : 'reef_rim';
      if (vein === 5 && hash % 5 === 1) block = 'salt_stone';
      if (y === h - 1) block = lava ? 'reef_rock' : 'island_turf';
      b.set(x, y, z, block);
      if (!lava && y === h - 1 && hash % 6 === 3) b.set(x, y + 1, z, 'palm_shade');
    });
  }
  return b.moved(at);
}

function arch(at: Vec3) {
  const b = Blueprint.centered(0, 0, 11, -2, 15);
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 9; ++i) {
      const bend = Math.floor(i * i / 19);
      const x = side * (7 - bend);
      const width = 1 + Number(i < 3 || i > 7);
      b.fill({ x: x - width, y: i, z: -1 }, { x: x + width, y: i, z: 1 }, i % 5 === 3 ? 'reef_rim' : 'reef_rock');
      if (i % 3 === 1) b.set(x + side, i, 2, 'petals');
    }
    for (let i = 0; i < 3; ++i) {
      const x = side * (3 - i);
      b.fill({ x, y: 9, z: -1 }, { x, y: 10, z: 1 }, 'reef_rim');
      b.fill({ x, y: 11, z: -1 }, { x, y: 11, z: 1 }, i < 2 ? 'island_turf' : 'palm_shade');
      b.set(x, 11 - i, 2, 'frond');
    }
  }
  b.fill({ x: 0, y: 8, z: -1 }, { x: 0, y: 11, z: 1 }, 'salt_stone');
  b.set(0, 9, 2, 'path_star').set(0, 8, 1, 'brass').set(0, 7, 1, 'bell');
  return b.moved(at);
}

function orchard(at: Vec3) {
  const b = Blueprint.centered(0, 0, 12, -1, 18);
  for (const s of [-1, 1]) {
    b.fill({ x: s, y: -1, z: -1 }, { x: 0, y: 9, z: 1 }, 'cedar');
    for (let i = 1; i <= 5; i++) {
      b.fill({ x: s * i, y: i + 2, z: 0 }, { x: s * i, y: i + 4, z: 0 }, 'palm_bark');
      b.set(s * i, 0, 0, 'cedar').set(0, 0, s * i, 'cedar');
    }
  }
  for (const [cx, y, cz, radius] of [[-5, 9, 0, 4], [5, 10, 0, 5], [1, 11, -3, 4], [0, 13, 1, 5], [-3, 10, 3, 3]]) {
    b.columns(cx, cz, radius, (x, z, d) => {
      const seed = Math.abs(97 + x * z + 11 * x - 13 * z);
      const h = Math.ceil((1 - d / radius) * 3);
      for (let j = -1; j <= h; j++)
        b.set(x, y + j, z, j === -1 ? 'palm_shade' : j === h ? (seed % 7 ? 'bud' : 'petals') : 'frond');
      if (seed % 8 === 0) b.set(x, y - 2, z, 'mango');
      if (seed % 13 === 1) b.fill({ x, y: y - 3, z }, { x, y: y - 2, z }, 'frond');
    });
  }
  return b.moved(at);
}

function temple(at: Vec3) {
  const b = Blueprint.centered(0, 0, 10, -3, 17);
  for (let i = 0; i < 4; ++i) b.fill({ x: i - 8, y: i, z: i - 5 }, { x: 8 - i, y: i, z: 5 - i }, 'salt_stone');
  for (const s of [-1, 1]) {
    for (const z of [-2, 2]) for (let y = 4; y <= 10; y++) {
      const wide = y === 4 || y === 9;
      const x = s * 4;
      b.set(x, y, z, wide ? 'brass' : 'limewash');
      if (wide) b.set(x - s, y, z, 'path_star').set(x + s, y, z, 'salt_stone');
    }
    for (let i = 0; i <= 4; ++i) b.set(s * (8 - i), 4 + i, -1, 'stone_bricks');
  }
  for (let i = 0; i <= 4; ++i)
    b.fill({ x: i - 6, y: 10 + i, z: -3 }, { x: 6 - i, y: 10 + i, z: 3 }, i === 1 || i === 3 ? 'brass' : 'tide_tile');
  b.fill({ x: 0, y: 4, z: -1 }, { x: 0, y: 7, z: -1 }, 'deep_gem').set(0, 8, -1, 'lagoon_gem');
  b.set(0, 12, 4, 'path_star');
  return b.moved(at);
}

export const landmarkBuilders = { house: coastHouse, palm: coastPalm, stack: seaStack, arch, orchard, temple };

/** Fixed trails and a landmark per stop. Items at the shore and in the ruins are spawned by the game. */
export function islandSites(i: Island): Blueprint[] {
  return buildIslandSites(i, landmarkBuilders);
}

export function buildIslandSites(i: Island, builders: typeof landmarkBuilders): Blueprint[] {
  const { house, palm, stack, arch, orchard, temple } = builders;
  const at = (x: number, z: number, y = 65) => ({ x: i.x + x, y, z: i.z + z });
  const side = i.index % 2 === 0 ? -1 : 1;
  const s: Blueprint[] = [];
  const tile = Blueprint.centered(0, 0, i.radius + 3, -5, 6);
  for (let z = -2; z <= i.radius + 1; ++z) {
    for (let x = -1; x <= 1; ++x) {
      const wharf = z > i.radius - 6;
      const top = wharf ? 'jetty' : z % 4 === 0 && x === 0 ? 'path_star' : 'path_tile';
      tile.set(x, -1, z, top).set(x, 0, z, 'air');
      if (wharf && Math.abs(x) === 1 && (z === i.radius || z === i.radius - 5))
        tile.fill({ x, y: -5, z }, { x, y: 0, z }, 'pillar').set(x, 1, z, 'bell');
    }
  }
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (Math.abs(x) === 2 && Math.abs(z) === 2) tile.set(x, 0, z, 'deep_gem').set(x, 1, z, 'brass');
    tile.set(x, -1, z, x === 0 || z === 0 ? 'brass' : 'salt_stone');
  }
  for (const p of [i.cache, i.fruit, i.timber]) {
    const x = Math.floor(p.x - i.x), z = Math.floor(p.z - i.z);
    tile.set(x, -1, z, i.kind === 'caldera' ? 'plum_rock' : 'island_turf').set(x, 0, z, 'air');
  }
  tile.set(0, -1, i.radius + 2, 'rope_ladder[facing=south]').set(0, -2, i.radius + 2, 'rope_ladder[facing=south]');

  switch (i.kind) {
    case 'arch':
      s.push(arch(at(0, -8)), palm(at(-9 * side, 1), -side, 8));
      break;
    case 'grove':
      s.push(orchard(at(0, -8)), house(at(-8 * side, 1), { roof: 'dusk_tile', wall: 'seafoam' }));
      break;
    case 'temple':
      s.push(temple(at(0, -10)), stack(at(-10 * side, -1), 10, 2));
      break;
    case 'mill':
      s.push(house(at(0, -6), { roof: 'tide_tile', wall: 'limewash', loft: true }), stack(at(-10 * side, -3), 9, 3));
      break;
    case 'lagoon': {
      s.push(stack(at(3, -8), 13, 4), stack(at(-4, -8), 16, 5), palm(at(-8, 1), -1));
      const falls = Blueprint.centered(0, 0, 4, -2, 14);
      for (let x = -2; x <= 2; ++x) {
        const y = x < 1 ? 13 : 11;
        falls.fill({ x, y: 0, z: -2 }, { x, y, z: 0 }, 'sea_glass');
        falls.fill({ x, y: 0, z: 1 }, { x, y: x % 2 ? y : 6, z: 1 }, x % 2 ? 'sea_glass' : 'lagoon_gem');
        falls.set(x, y, 1, 'spray').set(x, 0, 2, 'spray').set(x, 0, 3, 'sea_glass');
      }
      s.push(falls.moved(at(0, -7)));
      break;
    }
    case 'caldera': {
      s.push(stack(at(-2, -10), 15, 6, true), stack(at(4, -9), 12, 4, true));
      const rock = Blueprint.centered(0, 0, 5, -1, 16);
      for (let y = 0; y < 15; y++) {
        const x = Math.round(Math.sin(y * 0.48));
        rock.set(x, y, Math.floor(4 - y / 5), 'sunset_crystal');
        if (y % 3) rock.set(x + 1, y, Math.floor(4 - y / 5), 'hibiscus');
      }
      s.push(rock.moved(at(-1, -9)));
      break;
    }
  }
  s.push(palm(at(8 * side, 4), side, 8), palm(at(-7 * side, 7), -side, 6));
  // Never bury a treasure under the foot of a large rock, even with a custom route.
  for (const p of [i.cache, i.timber, i.fruit]) {
    const x = Math.floor(p.x - i.x), z = Math.floor(p.z - i.z);
    tile.fill({ x: x - 1, y: 0, z: z - 1 }, { x: x + 1, y: 2, z: z + 1 }, 'air');
  }
  s.push(tile.moved(at(0, 0)));
  return s;
}
