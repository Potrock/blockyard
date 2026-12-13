import type { MapZone, TerrainMap, Vec3 } from '@platform';

/** Islands use metres. Local south (+Z) is the landing side of each island. */
export type IslandKind = 'harbour' | 'arch' | 'grove' | 'caldera' | 'temple' | 'mill' | 'lagoon';
export interface Island {
  index: number;
  kind: IslandKind;
  name: string;
  x: number;
  z: number;
  radius: number;
  phase: number;
  /** Landing, launch and beacon are outside any building, on a level apron. */
  landing: Vec3;
  launch: Vec3;
  beacon: Vec3;
  cache: Vec3;
  fruit: Vec3;
  timber: Vec3;
}

export interface ChartOptions {
  seed?: number;
  /** Optional whirlpools. Salvage remains available in calm water. */
  currents?: boolean;
  /** Number of destinations besides the harbour, from 1 to 16. */
  count?: number;
  /** A name and landmark per stop, in sailing order. Omitted fields use the generator. */
  stops?: readonly { name?: string; kind?: Exclude<IslandKind, 'harbour'> }[];
  home?: string;
}

const names = [
  'Coral Gate', 'Honeygrove', 'Cinder Crown', 'Cloudstep', 'Windward', 'Star Pool',
  'Two Sisters', 'Poppy Reach', 'Blue Kiln', 'Alabaster', 'Tumble Cay', 'Turtle Bay',
  'Gulls’ Rest', 'Candleglass', 'Red Rock', 'Marigold',
];
const kinds = ['arch', 'grove', 'caldera', 'temple', 'mill', 'lagoon'] as const;
export const sea = 63;

/** Stable placements, independent of the order in which chunks arrive. */
export function chart(options: ChartOptions = {}) {
  const seed = options.seed ?? 8675;
  const count = options.count ?? options.stops?.length ?? 5;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0x7fffffff) throw Error('Choose an island seed from 0 to 2147483647.');
  if (!Number.isInteger(count) || count < 1 || count > 16) throw Error('Choose 1 to 16 destinations.');
  let state = seed;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const islands: Island[] = [];
  function add(x: number, z: number, radius: number, kind: IslandKind, name: string) {
    const home = !islands.length;
    const local = (u: number, v: number, y = 65) => ({ x: x + u + 0.5, y, z: z + v + 0.5 });
    const side = islands.length % 2 === 0 ? -1 : 1;
    islands.push({
      index: islands.length, x, z, radius, kind, name: name.slice(0, 36), phase: rand() * Math.PI * 2,
      landing: local(0, home ? 22 : radius - 5),
      launch: local(0, radius + (home ? 9 : 5), sea),
      beacon: home ? local(2, 17) : local(0, 0),
      cache: home ? local(-5, 15) : local(side * 6, -4),
      fruit: home ? local(-6, 17) : local(-side * 6, 4),
      timber: home ? local(6, 17) : local(side * 6, 5),
    });
  }
  add(0, -15, 26, 'harbour', options.home ?? 'Sunwake Harbour');
  for (let i = 0; i < count; ++i) {
    const outer = i >= 6;
    const step = 2 * Math.PI / (outer ? Math.max(6, count - 6) : Math.min(6, Math.max(3, count)));
    // Begin the outer loop beyond the final inner stop. The next crossing
    // stays clear of the inner beaches for every permitted destination count.
    const angle = (outer ? -0.59 : 0.29) + (outer ? i - 6 : i) * step + (rand() - 0.5) * 0.14;
    const distance = (outer ? 141 : 73) + rand() * 10;
    const stop = options.stops?.[i];
    const kind = stop?.kind ?? kinds[i % kinds.length];
    if (!kinds.includes(kind)) throw Error('Unknown island landmark ' + kind);
    add(Math.round(Math.sin(angle) * distance), Math.round(Math.cos(angle) * distance) - 15,
      15 + Math.floor(rand() * 4), kind, stop?.name?.trim() || names[i]);
  }
  return { seed, islands, currents: options.currents ?? true };
}
export type SeaChart = ReturnType<typeof chart>;

/** Irregular coves and shelf. The same shoreline guides the boat, map and terrain. */
export function shoreRadius(isle: Island, angle: number) {
  const r = isle.radius;
  const p = isle.phase;
  const wave = 0.049 * Math.cos(3 * angle + p) + 0.032 * Math.sin(5 * angle - p) + 0.023 * Math.cos(7 * angle + p);
  return r * (1 + wave - (isle.index === 0 ? 0.18 * Math.sin(angle) ** 2 : 0));
}

/** Signed distance to the approximated beach. Positive out at sea. */
export function coastDistance(isle: Island, x: number, z: number) {
  const dx = x - isle.x - 0.5, dz = z - isle.z - 0.5;
  return Math.hypot(dx, dz) - shoreRadius(isle, Math.atan2(dz, dx));
}

export function nearestIsland(chart: SeaChart, x: number, z: number) {
  let best = Infinity, nearest = chart.islands[0];
  for (const island of chart.islands) {
    const distance = Math.hypot(island.x + 0.5 - x, island.z + 0.5 - z) - island.radius;
    if (distance < best) { best = distance; nearest = island; }
  }
  return nearest;
}

const zone = (top: string, fill: string, groundCover = 0): MapZone => ({
  surface: { top, bed: 'shell_sand', fill, depth: 4 }, roughness: 0,
  grass: '#87c967',
  scatter: groundCover ? [{ block: 'short_grass', density: groundCover }, { block: 'poppy', density: 0.02 }] : [],
});

/** The navigable sea and beaches of a chart. Visit each island's neighbourhood only.
 * Keep dry ground at 65 under the kit's town, trails, chests and campsites. */
export function islandMap(plan: SeaChart): TerrainMap {
  const extent = Math.max(...plan.islands.map((i) => Math.max(Math.abs(i.x), Math.abs(i.z)) + i.radius + 24));
  const half = Math.ceil(extent / 16) * 16, width = 2 * half + 1;
  const heights = new Uint16Array(width * width).fill(43 * 256);
  const zones = new Uint8Array(heights.length);
  for (const isle of plan.islands) {
    const r = isle.radius + 20;
    for (let z = -r; z <= r; ++z) for (let x = -r; x <= r; ++x) {
      const d2 = x * x + z * z;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2) - shoreRadius(isle, Math.atan2(z, x));
      const ripple = Math.sin(0.46 * x + isle.phase) * Math.sin(0.49 * z - isle.phase);
      let h = 64.5;
      if (d > -3) h = d <= 0 ? 62.87 - d * 0.54 : 62.87 - d * (0.61 + d * 0.037) + ripple * Math.min(d, 1) * 0.48;
      const at = (isle.z + z + half) * width + half + isle.x + x;
      const fixed = Math.round(h * 256);
      if (fixed <= heights[at]) continue;
      heights[at] = fixed;
      const apron = z >= -4 && z <= 10 && Math.abs(x) < 9;
      zones[at] = d > -3.2 + ripple * 1.16 ? 0 : isle.kind === 'caldera' ? 4 : isle.kind === 'lagoon' ? 3 :
        isle.index === 0 || apron ? 1 : 2;
    }
  }
  return {
    origin: { x: -half, z: -half }, cell: 1, width, depth: width, heights, zones,
    palette: [
      zone('shell_sand', 'shell_sand'), zone('island_turf', 'dirt'), zone('island_turf', 'dirt', 0.18),
      zone('shell_sand', 'shell_sand'), zone('plum_rock', 'plum_rock'),
    ],
    outside: { height: 43, zone: 0 },
  };
}
