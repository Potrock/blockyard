import { Blueprint } from '@platform';
import { box, disc, hash, Place, ring, slab, type Canvas } from './build';
import { spawnAt, type MapSpec, type PostSpec } from './kit';
import { banner, commandPost, crates, lamp } from './props';
import { tieFighter, xfighter } from './ships';

/**
 * Verdant Array. An orbital transmitter in a flooded caldera, one sector west of the spaceport.
 * The shorter field has two raised walks overlooking the centre, with ways under them. From a
 * forward post there's a quick path to the ring, or a longer one through the trees to the far walk.
 * Rotate the two halves together so either side gets the same runs to the posts.
 */
const OX = -768;
const Y = 64;
const X = 74;
const Z = 44;
const forest = new Blueprint({ x: OX - 96, y: Y - 3, z: -68 }, { x: 193, y: 48, z: 137 });
const basin = new Blueprint({ x: OX - 208, y: Y - 1, z: -208 }, { x: 417, y: 1, z: 417 });
const c = new Place(forest, OX, 0);
const steel = 'durasteel_dark';
const rim = 'hull_dark';
const lit = 'array_light';
const moss = 'array_moss';
const stone = 'deepslate';
const rock = (x: number, y: number, z: number) => (hash(x >> 1, z >> 1, y) < 0.27 ? 'frost_rock' : stone);
const deck = (x: number, _: number, z: number) => (x % 5 === 0 || z % 7 === 0 ? 'floor_grate' : 'hangar_floor');
const local = (x: number, y: number, z: number) => ({ x: OX + x + 0.5, y: Y + y, z: z + 0.5 });

/** A broken shelf of basalt, low at one end. */
function shelf(b: Canvas, cx: number, cz: number, r: number, h: number, seed: number) {
  disc(cx + 0.5, cz + 0.5, r, (x, z, d) => {
    const edge = hash(x >> 1, z >> 1, seed);
    const height = Math.round(h * (1 - (d / r) ** 2) + 1.5 * (edge - 0.45));
    if (height < 1) return;
    box(b, x, Y, z, x, Y + height - 1, z, rock);
    if (edge < 0.64) b.set(x, Y + height - 1, z, moss);
    if (hash(x, z, seed + 1) < 0.18) b.set(x, Y + height, z, 'fern');
  });
}

/** Tall trees with fluted trunks, buttress roots and branches that fan into broad flat crowns. */
function tree(b: Canvas, cx: number, cz: number, r: number, h: number) {
  const seed = cx * 97 + cz;
  const wood = (x: number, _: number, z: number) => (hash(x, z, seed) < 0.74 ? 'spruce_log' : 'oak_log');
  disc(cx + 0.5, cz + 0.5, r + 1, (x, z, d) => {
    const root = hash(x, z, seed + 1);
    if (d < r + root * 0.45) box(b, x, Y, z, x, Y + h, z, wood);
    else if (root < 0.4) box(b, x, Y, z, x, Y + 1 + Math.floor(root * 8), z, wood);
  });
  // Ferns, ochre shelf fungi and hanging vines break up the trunk between its roots and crown.
  for (let i = 0; i < 6; i++) {
    const a = seed + i * 2.4;
    const x = cx + Math.round((r + 0.6) * Math.cos(a));
    const z = cz + Math.round((r + 0.6) * Math.sin(a));
    const y = Y + 4 + Math.round(hash(cx, i, cz) * (h - 12));
    if (i % 3 === 0) {
      box(b, x, y, z, x, y + 3, z, 'spruce_leaves');
      box(b, x - 1, y + 3, z - 1, x + 1, y + 3, z + 1, moss);
      b.set(x, y + 4, z, 'fern');
    } else {
      box(b, x, y, z, x + 1, y, z + 1, i === 1 ? 'orange_concrete' : 'spruce_planks');
      if (i === 1) b.set(x, y - 1, z, 'pad_amber');
    }
  }
  for (let k = 0; k < 5; k++) {
    const angle = k * 1.257 + seed;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const reach = r + 2 + Math.floor(4 * hash(seed, k, 2));
    const cap = Y + h - Math.floor(hash(cx, cz, k) * 6);
    for (let j = 0; j < reach; j++) {
      const x = cx + Math.round(dx * j),
        z = cz + Math.round(dz * j);
      const y = cap - Math.floor((reach - j) * 0.63);
      box(b, x, y - 1, z, x + 1, y, z + 1, wood);
    }
    const u = cx + Math.round(dx * reach),
      v = cz + Math.round(dz * reach);
    const size = 3 + Math.round(hash(seed, k) * 3);
    disc(u + 0.5, v + 0.5, size, (x, z, d) => {
      const t = hash(x, z, seed + k);
      if (d > size - t) return;
      const top = cap + Math.floor(3.5 - (d * 3) / size + t);
      box(b, x, cap, z, x, top, z, d < size - 1.6 || t < 0.3 ? moss : 'spruce_leaves');
      if (t > 0.9 && d > size * 0.6) {
        const end = Math.max(Y + 6, cap - 2 - Math.floor(hash(x, z, 4) * 7));
        box(b, x, end, z, x, cap - 1, z, 'spruce_leaves');
        if (t > 0.978) b.set(x, end, z, 'pad_amber');
      }
    });
  }
}

/** The rim is outside the walking grid. Exposed rock gives way to hanging gardens and light. */
function valley() {
  basin.fill(basin.origin, { x: OX + 208, y: Y - 1, z: 208 }, 'grass_block');
  for (let z = -68; z <= 68; z++)
    for (let x = -96; x <= 96; x++) {
      const d = Math.max(Math.abs(x) - X, Math.abs(z) - Z);
      const t = hash(x, z, 9);
      if (d > 0) {
        const a = 5 * Math.sin(x / 7 + z / 5) + 4 * Math.cos(z / 8 - x / 6);
        const h = Math.max(7, 9 + Math.floor(a + 0.65 * d + 4 * hash(x >> 2, z >> 2)));
        box(c, x, Y, z, x, Y + h - 2, z, rock);
        c.set(x, Y + h - 1, z, moss);
        continue;
      }
      const path = Math.min(Math.abs(z - 11 * Math.sin(x * -0.048)), Math.abs(Math.abs(z) - 29 + 4 * Math.cos(x / 8)));
      const dirt = path + t * 2 < 4.8;
      c.set(x, Y - 1, z, dirt ? (t < 0.16 ? 'gravel' : 'podzol') : t < 0.08 ? moss : 'grass_block');
      if (dirt || t > 0.24) continue;
      c.set(x, Y, z, t < 0.012 ? 'cornflower' : t < 0.02 ? 'poppy' : t < 0.12 ? 'fern' : 'short_grass');
    }
  // Natural pools behind either catwalk. The water is only one step below the bank.
  for (const s of [-1, 1]) {
    for (let x = -23; x <= 23; x++) {
      const bank = 34 + Math.round(3 * Math.sin(0.44 * x) + 1.8 * hash(x, s));
      for (let z = bank; z <= Z; z++) {
        c.set(x, Y, s * z, 'air');
        c.set(x, Y - 1, s * z, 'water');
        c.set(x, Y - 2, s * z, moss);
      }
    }
    for (const x of [-9, 9]) {
      const high = 9 + Math.round(3 * hash(x, s));
      box(c, x - 1, Y, s * Z, x + 1, Y + high, s * Z, 'water');
      box(c, x - 2, Y + high + 1, s * Z, x + 2, Y + high + 1, s * Z, moss);
    }
    for (let i = -84; i <= 84; i += 14) {
      const z = s * (48 + Math.round(10 * hash(i, s)));
      tree(c, i, z, 3, 26 + Math.floor(14 * hash(i, z)));
    }
    for (let z = -36; z <= 36; z += 14) tree(c, s * 82, z, 3, 29 + Math.round(8 * hash(z, s)));
  }
}

/** The central relay. A broken gold outer band, dark ceramic ribs, a continuous luminous inner coil. */
function relay() {
  disc(0.5, 0.5, 14, (x, z, d) => {
    if (Math.abs(x) + Math.abs(z) > 18) return;
    c.set(x, Y, z, 'air');
    c.set(x, Y - 1, z, d > 13 || (d > 8 && d < 9) ? steel : d > 7.5 && d <= 8 ? lit : d < 5 ? 'floor_grate' : 'base_panel');
  });
  for (let z = -18; z <= 18; z++)
    for (let y = 0; y <= 40; y++) {
      const r = Math.hypot(z, y - 21);
      if (r < 12.4 || r > 17.8) continue;
      const angle = Math.atan2(y - 21, z);
      const band = Math.abs(Math.cos(8 * angle));
      const brace = band > 0.945;
      if (r > 16.1 && band < 0.36) continue;
      const width = brace ? 3 : r > 14 ? 2 : 1;
      const face = r < 13.7 ? lit : brace ? steel : r > 16 ? 'orange_concrete' : r < 15.1 ? rim : 'hull';
      box(c, -width, Y + y, z, width, Y + y, z, face);
      if (brace && r > 14.4 && r < 16.4) for (const s of [-1, 1]) c.set(s * width, Y + y, z, 'pad_amber');
    }
  for (const s of [-1, 1]) {
    const b = new Place(c, 0, 0, s === 1 ? 0 : 2);
    // Massive legs transfer the ring's weight to a pair of splayed footings.
    box(b, -4, Y, 8, 4, Y + 2, 12, steel);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = side * (8 - Math.floor(i / 1.5));
        box(b, x - 1, Y + i, 10, x + 1, Y + i, 12, i === 2 ? 'orange_concrete' : rim);
        b.set(x, Y + i, 10, i % 3 ? 'hull' : lit);
      }
    }
    box(b, -10, Y, 7, -8, Y + 1, 10, 'crate_metal');
    box(b, -7, Y, -5, -5, Y + 1, -2, steel);
    box(b, -7, Y + 1, -4, -7, Y + 1, -3, 'hazard');
    box(b, 3, Y, -6, 5, Y, -5, 'durasteel');
    lamp(b, -8, Y, -8, lit, 4);
  }
  commandPost(c, 0, Y, 2, lit);
}

/** A raised arc across a flank. Both ends have steps, the ground lane runs under the deck. */
function catwalk(b: Canvas) {
  box(b, -20, Y + 3, -27, 20, Y + 3, -23, deck);
  for (const s of [-1, 1]) {
    const n = new Place(b, s * 20, -25, s === 1 ? 0 : 2);
    for (let i = 1; i <= 7; i++) {
      const y = Y + 3 - Math.ceil(i / 2);
      box(n, i, Y - 1, -2, i, y, 2, i % 2 ? steel : 'hangar_floor');
      if (i % 2) box(n, i, y + 1, -2, i, y + 1, 2, slab('hull'));
    }
    for (const x of [-20, -11, -2, 7, 16]) {
      const z = -25 + 2 * s;
      box(b, x, Y, z, x + 1, Y + 2, z, steel);
      box(b, x, Y + 4, z, x + 4, Y + 4, z, rim);
      b.set(x, Y + 4, z, lit);
      b.set(x, Y + 2, z, 'pad_amber');
    }
  }
  box(b, -3, Y + 4, -26, -2, Y + 5, -24, 'crate_metal');
  box(b, 10, Y + 4, -25, 12, Y + 4, -24, 'crate');
  shelf(b, 0, -36, 6, 6, 782);
  shelf(b, -19, -32, 4, 4, 11);
  shelf(b, 16, -35, 5, 4, 89);
}

/** A generator station open to the jungle. The two forward posts are a half-turn apart. */
function station(b: Canvas, accent: string) {
  disc(0.5, 0.5, 11, (x, z, d) => {
    b.set(x, Y, z, 'air');
    b.set(x, Y - 1, z, d > 10 ? steel : d > 9 ? 'floor_grate' : 'hangar_floor');
  });
  for (let i = 0; i < 4; i++) {
    const q = new Place(b, 0, 0, i);
    box(q, -7, Y, -7, -5, Y + 5, -5, (x, y) => (y === Y + 4 ? 'orange_concrete' : x === -6 ? rim : steel));
    box(q, -6, Y + 1, -5, -6, Y + 3, -5, lit);
    box(q, -6, Y + 5, -5, -6, Y + 5, 5, rim);
    box(q, -6, Y + 5, -3, -6, Y + 5, 3, 'imperial_light');
    box(q, -5, Y + 6, -4, -5, Y + 6, 4, 'hull');
    box(q, -5, Y, -4, -5, Y, -2, 'crate_metal');
    if (i % 2) box(q, -4, Y, -2, -3, Y + 1, -1, 'durasteel');
  }
  ring(b, 0.5, 0.5, 5.5, Y + 7, Y + 7, accent);
  ring(b, 0.5, 0.5, 5, Y + 8, Y + 8, steel);
  for (let y = 8; y < 15; y++) {
    const r = 4.7 - (y - 8) * 0.32;
    ring(b, 0.5, 0.5, r, Y + y, Y + y, y % 3 === 0 ? lit : rim);
  }
  box(b, 0, Y + 14, 0, 0, Y + 20, 0, 'vaporator_pipe');
  b.set(0, Y + 21, 0, 'pad_amber');
  commandPost(b, 0, Y, 2, accent);
}

/** A recessed landing bay. The ship sits on the service apron above it, clear of the two exits. */
function hangar(b: Canvas, imperial: boolean) {
  const plate = imperial ? 'durasteel' : 'rebel_panel';
  const accent = imperial ? 'imperial_light' : 'rebel_light';
  box(b, -13, Y, -12, 9, Y, 12, 'air');
  box(b, -13, Y - 1, -12, 9, Y - 1, 12, deck);
  box(b, -13, Y, -11, -11, Y + 8, 11, plate);
  box(b, -13, Y + 7, -11, 4, Y + 7, 11, steel);
  box(b, -13, Y + 8, -10, 4, Y + 8, 10, deck);
  if (imperial) tieFighter(new Place(b, -6, 0), Y + 9);
  else xfighter(new Place(b, -6, 0, 2), Y + 9);
  for (const side of [-1, 1]) {
    const z = side * 10;
    for (const x of [-9, -2, 4]) {
      box(b, x, Y, z - 1, x + 1, Y + 7, z + 1, plate);
      box(b, x, Y + 1, z - side, x, Y + 5, z - side, accent);
      box(b, x, Y + 6, -10, x + 1, Y + 6, 10, plate);
    }
    box(b, -9, Y + 6, z / 2, 3, Y + 6, z / 2, accent);
    crates(b, -7, Y, z - 1, 3, 3, 2);
    banner(b, 6, Y, z, imperial ? 'banner_imperial' : 'banner_rebel');
    box(b, 3, Y, z / 2, 5, Y + 1, z / 2, steel);
    box(b, 3, Y + 1, z / 2, 5, Y + 1, z / 2, 'hazard');
  }
  commandPost(b, 0, Y, 0, accent);
}

valley();
for (const team of [0, 1] as const) {
  const side = new Place(c, 0, 0, 2 * team);
  for (const [x, z, r, h] of [
    [-63, 21, 3, 28],
    [-56, -29, 3, 33],
    [-44, -11, 3, 25],
    [-44, 36, 3, 33],
    [-27, -16, 3, 31],
    [-20, 22, 3, 26],
    [-15, -7, 2, 24],
    [-36, -37, 2, 28],
    [-9, 32, 2, 22],
    [-65, -38, 2, 26],
    [-59, 40, 2, 23],
  ])
    tree(side, x, z, r, h);
  for (const [x, z, r, h] of [
    [-72, -23, 6, 5],
    [-61, -16, 4, 4],
    [-69, 32, 5, 6],
    [-54, 29, 5, 4],
    [-49, 4, 5, 4],
    [-41, -25, 7, 5],
    [-33, -3, 5, 4],
    [-24, 6, 4, 4],
    [-16, 14, 4, 4],
    [-12, -17, 4, 4],
    [-18, 40, 5, 6],
    [-29, 32, 5, 4],
    [-51, -40, 6, 7],
    [-37, 43, 5, 4],
    [-52, -19, 5, 5],
    [-18, -8, 3, 3],
  ])
    shelf(side, x, z, r, h, team + 9);
  // Shelter in the long outside lane, alternating with trunk and basalt cover.
  box(side, -42, Y, -32, -38, Y + 3, -30, steel);
  box(side, -42, Y + 2, -32, -38, Y + 2, -30, 'orange_concrete');
  box(side, -40, Y + 4, -34, -38, Y + 4, -28, slab('hull'));
  crates(side, -49, Y, -5, 3, 4, 2);
  crates(side, -22, Y, -15, 2, 4, 2);
  crates(side, -12, Y, 2, 2, 4, 2);
  crates(side, -4, Y, -21, 4, 2, 2);
  crates(side, -48, Y, 20, 3, 3, 3);
  crates(side, -70, Y, 15, 3, 3, 2);
  catwalk(side);
  station(new Place(side, -34, 12), team ? 'pad_blue' : 'pad_amber');
  hangar(new Place(side, -61, 0), team === 1);
}
relay();

const sites = [
  [-61, 0, 'the flight deck'],
  [-34, 12, 'the uplink'],
  [0, 0, 'the array'],
  [34, -12, 'the substation'],
  [61, 0, 'the landing bay'],
] as const;
const pads = [
  [-8, -5],
  [-8, 5],
  [-5, -2],
  [-5, 2],
  [-2, -7],
  [-2, 7],
  [2, -3],
  [2, 3],
  [6, 0],
];
const around = [
  [-9, 0],
  [-8, 4],
  [-3, 8],
  [3, 8],
  [9, 0],
  [8, -1],
  [3, -8],
  [-3, -8],
  [-8, -2],
  [8, 2],
];
const plaza = [
  [-10, -1],
  [-10, 5],
  [-6, 6],
  [-3, -7],
  [10, 1],
  [10, -5],
  [6, -6],
  [3, 7],
  [9, -3],
  [-9, 3],
];
const posts: PostSpec[] = sites.map(([x, z, name], i) => {
  const locked = i === 0 || i === 4;
  const face = i < 2 ? 1 : -1;
  return {
    id: 'ABCDE'[i],
    name,
    at: local(x, 0, z),
    radius: locked ? 7 : 8,
    locked,
    owner: i < 2 ? 0 : i > 2 ? 1 : null,
    spawns: (locked ? pads : i === 2 ? plaza : around).map(([dx, dz]) => {
      const sx = x + face * dx,
        sz = z + face * dz;
      return spawnAt(OX + sx, Y, sz, OX + (i === 2 ? x : x + face * 16), 0);
    }),
  };
});

export const VERDANT: MapSpec = {
  id: 'verdant',
  name: 'Verdant Array',
  blurb: 'Fight through the jungle and seize the orbital relay.',
  floorY: Y,
  time: 0.63,
  ground: { top: 'grass_block', fill: 'dirt' },
  structures: [basin, forest],
  terraform: [],
  bounds: { min: local(-X, -2, -Z), max: local(X, 12, Z) },
  posts,
  home: spawnAt(OX - 26, Y + 13, 5, OX, 0),
  overview: { position: local(-42, 32, 44), target: local(0, 7, 0) },
  intro: [
    { at: local(-65, 19, 16), look: local(-26, 7, 9) },
    { at: local(-38, 23, 4), look: local(-12, 6, 9) },
    { at: local(-19, 14, 6), look: local(6, 10, -2) },
    { at: local(19, 14, -6), look: local(-6, 10, 2) },
    { at: local(38, 23, -4), look: local(12, 6, -9) },
    { at: local(65, 19, -16), look: local(26, 7, -9) },
  ],
  hotspots: [...posts.slice(1, 4).map((p) => p.at), local(9, 4, -25), local(-9, 4, 25)],
};
