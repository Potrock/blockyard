import { Blueprint, type Vec3 } from '@platform';

export type Roof = 'sun_tile' | 'tide_tile' | 'dusk_tile';
export type Wall = 'limewash' | 'mango' | 'seafoam';

/** A room faces +Z. The origin is inside the doorway at floor height. */
export function coastHouse(at: Vec3, options: { roof?: Roof; wall?: Wall; loft?: boolean; shop?: boolean } = {}) {
  const { roof = 'sun_tile', wall = 'limewash', loft = false, shop = false } = options;
  const b = Blueprint.centered(0, -3, 6, -4, 14);
  const last = loft ? 7 : 3;
  b.fill({ x: -3, y: -4, z: -6 }, { x: 3, y: -1, z: 0 }, 'salt_stone');
  for (let y = 0; y <= last; y++) {
    const h = y % 4;
    for (let x = -3; x <= 3; x++) for (let z = -6; z <= 0; z++) {
      const edge = Math.abs(x) === 3, end = z === 0 || z === -6;
      if (!edge && !end) {
        b.set(x, y, z, h === 3 ? 'jetty' : 'air');
        continue;
      }
      if (z === 0 && y < 3 && (x === 0 || shop && y > 0 && Math.abs(x) < 3)) continue;
      const window = end ? Math.abs(x) === 2 : z === -4 || z === -2;
      let block = edge && end || h === 3 ? 'cedar' : h === 0 ? 'caulk' : y >= 4 ? 'limewash' : wall;
      if (window && (h === 1 || h === 2)) block = 'casement';
      b.set(x, y, z, block);
    }
    for (const s of [-1, 1]) {
      if (h === 0) {
        b.set(2 * s, y, 1, 'shutter');
        if (!shop || y > 0) b.set(2 * s, y + 1, 1, s < 0 ? 'poppy' : 'dandelion');
      }
      if ((h === 1 || h === 2) && (!shop || y > 3)) b.set(3 * s, y, 1, 'shutter');
    }
  }

  // The overhang, ridge caps, gable braces and chimney break up the roof line.
  for (let i = 0; i <= 4; ++i) {
    const y = last + i;
    for (const x of new Set([i - 4, 4 - i])) {
      b.fill({ x, y, z: -7 }, { x, y, z: 1 }, i === 4 ? 'cedar' : roof);
      if (i && i < 4) b.fill({ x, y: y - 1, z: -7 }, { x, y: y - 1, z: 1 }, 'cedar');
      if (i === 0) b.fill({ x, y: y - 1, z: -6 }, { x, y: y - 1, z: 0 }, 'cedar');
    }
    for (let x = i - 3; x <= 3 - i; x++) for (const z of [-6, 0])
      b.set(x, y, z, x === 0 && i === 2 ? 'casement' : i === 0 ? 'caulk' : wall);
  }
  b.fill({ x: -2, y: last + 2, z: -5 }, { x: -2, y: last + 4, z: -5 }, 'salt_stone');
  b.set(-2, last + 5, -5, 'caulk').set(0, last + 3, 1, 'path_star');

  // A warm interior with a little writing nook and a ladder to an optional loft.
  for (let level = 0; level <= (loft ? 4 : 0); level += 4) {
    b.set(-2, level, -4, 'bookshelf').set(-2, level + 1, -4, 'bookshelf');
    b.set(-2, level, -3, 'raised_table').set(-2, level + 1, -3, 'bell');
    b.set(2, level, -1, 'cedar').set(2, level + 1, -1, 'bell');
    b.set(-1, level, -3, 'oak_stairs[facing=east,half=bottom]');
    if (level === 4) b.set(0, level, -5, 'blue_canvas').set(0, level, -4, 'sailcloth');
  }
  if (loft) for (let y = 0; y < 4; ++y) b.set(1, y, -5, 'rope_ladder[facing=south]');
  for (let x = -2; x <= 2; ++x) {
    const stripe = roof === 'tide_tile' ? 'canopy_blue' : 'canopy_red';
    const fabric = x % 2 === 0 ? stripe : 'canopy_white';
    b.set(x, 3, 1, fabric);
    if (shop) b.set(x, 3, 2, fabric);
  }
  if (shop) for (const x of [-2, 2]) b.fill({ x, y: 0, z: 2 }, { x, y: 2, z: 2 }, 'pole');
  return b.moved(at);
}

/** A walk-in lighthouse with a climbable shaft, a lamp gallery and a pennant. */
export function coastLight(at: Vec3) {
  const b = Blueprint.centered(0, 0, 6, -5, 26);
  function ring(y: number, outer: number, inner: number, block: string) {
    b.columns(0, 0, outer, (x, z, d) => { if (d >= inner) b.set(x, y, z, block); });
  }
  for (let y = -5; y < 0; ++y) ring(y, 4.8, 0, y === -1 ? 'jetty' : 'salt_stone');
  for (let y = 0; y < 14; ++y) {
    const r = y < 2 ? 3.65 : y < 7 ? 3.2 : y < 10 ? 2.9 : 2.34;
    const block = y === 0 ? 'caulk' : y === 1 || y === 12 ? 'brass' : Math.floor((y + 1) / 3) % 2 ? 'limewash' : 'hibiscus';
    ring(y, r, 1.52, block);
    if (y % 4 === 0 && y > 0) for (const s of [-1, 1]) b.set(0, y, s * Math.floor(r), 'casement').set(s * Math.floor(r), y, 0, 'casement');
    if (y <= 2) for (let z = 1; z < 5; ++z) b.set(0, y, z, 'air');
    b.set(0, y, -1, 'rope_ladder[facing=south]');
  }
  for (const x of [-1, 1]) b.set(x, 2, 4, 'bell');
  ring(13, 3.2, 1.5, 'cedar');
  ring(14, 4.15, 0, 'inkwell');
  b.set(0, 14, -1, 'rope_ladder[facing=south]');
  ring(15, 4.15, 3.32, 'railing');
  for (let y = 15; y < 19; ++y) {
    for (const x of [-2, 2]) for (const z of [-2, 2]) b.set(x, y, z, 'pillar');
    ring(y, 1.3, 0, y === 15 || y === 18 ? 'brass' : 'sol');
    if (y < 18) b.set(0, y, -1, 'air');
  }
  ring(19, 3.65, 0, 'inkwell');
  ring(20, 2.9, 0, 'sun_tile');
  ring(21, 1.75, 0, 'hibiscus');
  b.set(0, 22, 0, 'brass').fill({ x: 0, y: 23, z: 0 }, { x: 0, y: 26, z: 0 }, 'pole');
  b.fill({ x: 1, y: 25, z: 0 }, { x: 2, y: 26, z: 0 }, 'blue_canvas').set(3, 26, 0, 'mango');
  return b.moved(at);
}

/** A striped market stall. The vendors stand outside the counter so players can see their outfits. */
export function coastMarket(at: Vec3, cool = false) {
  const b = Blueprint.centered(0, 0, 3, -1, 5);
  for (const s of [-2, 2]) for (const z of [-1, 1])
    b.fill({ x: s, y: 0, z }, { x: s, y: 2, z }, 'pillar');
  for (let x = -2; x <= 2; ++x) {
    const fabric = x % 2 === 0 ? cool ? 'blue_canvas' : 'red_canvas' : 'sailcloth';
    for (let z = -2; z <= 1; z++) b.set(x, z === -1 || z === 0 ? 4 : 3, z, fabric);
    b.set(x, 3, 2, x % 2 === 0 ? cool ? 'canopy_blue' : 'canopy_red' : 'canopy_white');
    b.set(x, 3, 0, 'cedar');
    b.set(x, 0, 0, 'raised_table');
  }
  b.set(-2, 1, 0, 'bell').set(2, 1, 0, 'bell');
  // The market goods are smaller than a block and share the static scenery batch.
  return b.moved(at);
}

export const townBuilders = { house: coastHouse, light: coastLight, market: coastMarket };

/** Full blocks for the playable waterfront. Smaller decoration is batched separately. */
export function harborTown(center: Vec3) {
  return buildHarborTown(center, townBuilders);
}

export function buildHarborTown(center: Vec3, builders: typeof townBuilders) {
  const at = (x: number, y: number, z: number) => ({ x: x + center.x, y: y + center.y, z: z + center.z });
  const town = new Blueprint({ x: -19, y: -7, z: -20 }, { x: 39, y: 12, z: 53 });
  for (let x = -17; x <= 17; x++) for (let z = -20; z <= 17; z++) {
    if (Math.hypot(x / 1.13, z) > 18.5 && z < 12) continue;
    const height = z <= -4 ? 3 : Math.min(3, Math.max(0, -1 - z));
    const road = Math.abs(x) <= 2 || Math.abs(z + 1) <= 1 || z > 9 && Math.abs(x) < 10;
    const top = road ? ((x + z) % 17 === 0 ? 'salt_stone' : 'path_tile') : 'island_turf';
    town.fill({ x, y: -2, z }, { x, y: height - 1, z }, top);
    if (z < -1 && z >= -4 && Math.abs(x) <= 2) town.set(x, height - 1, z, 'jetty');
    if (z === -4 && Math.abs(x) > 2) town.fill({ x, y: 0, z }, { x, y: 2, z }, 'reef_rim');
    if (z === -4 && Math.abs(x) > 2 && x % 4 === 0) town.set(x, 3, z, 'bell');
  }
  // Boardwalk, fingers and fenders.
  for (let z = 13; z <= 30; z++) for (let x = -18; x <= 18; ++x) {
    if (z > 18 && Math.abs(x) > 2 && !(Math.abs(x) >= 13 && Math.abs(x) <= 15 && z < 26)) continue;
    const edge = z === 18 || z === 13;
    const head = z > 18 && (Math.abs(x) === 2 || Math.abs(x) === 15);
    town.set(x, -1, z, edge || head || z === 30 ? 'cedar' : 'jetty');
    if (z === 16 && x % 8 === 0) town.set(x, -1, z, 'path_star');
    if (edge && Math.abs(x) > 6 && x % 4 === 0 || head && (z === 20 || z === 30 || z === 25 && Math.abs(x) === 15)) {
      town.fill({ x, y: -7, z }, { x, y: 0, z }, 'pillar');
      town.set(x, 1, z, 'bell');
    }
  }
  town.set(0, -1, 31, 'rope_ladder[facing=south]').set(0, -2, 31, 'rope_ladder[facing=south]');
  // A little raised island of masonry beneath the light.
  town.columns(11, 8, 5.4, (x, z, d) => {
    const top = d > 4.8 ? 0 : 1;
    town.fill({ x, y: -3, z }, { x, y: top, z }, 'reef_rock');
    town.set(x, top, z, 'salt_stone');
  });
  for (let i = 0; i < 3; i++) for (let x = 10; x <= 12; x++)
    town.set(x, i - 1, 15 - i, 'jetty');
  const cottages: [number, number, number, Roof, Wall, boolean][] = [
    [-8, 0, 9, 'sun_tile', 'mango', true], [-16, 0, 5, 'tide_tile', 'limewash', false],
    [-10, 3, -6, 'tide_tile', 'seafoam', false], [1, 3, -8, 'dusk_tile', 'limewash', true],
    [11, 3, -5, 'sun_tile', 'mango', true],
  ];
  return [
    town.moved(center),
    ...cottages.map(([x, y, z, roof, wall, loft], i) => builders.house(at(x, y, z), { wall, roof, loft, shop: i === 0 })),
    builders.light(at(11, 2, 8)), builders.market(at(-5, 0, 14)), builders.market(at(6, 0, 14), true),
  ];
}
