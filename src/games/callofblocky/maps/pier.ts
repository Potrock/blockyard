import { Blueprint, type BlockRef } from '@platform';
import { FONT, hash, layout, palm, Place, slab, spawnAt, sprite, stairs, type Fill, type MapSpec } from './kit';

/**
 * Neon Pier. The wheel and its queue run along the water on the north side. The short
 * route is the plaza. The south arcade has a covered route underneath a second-storey
 * balcony, reached from either team's side. All the shop doors open onto a second exit.
 */
const OX = 512;
const OZ = 512;
const FLOOR = 64;
const WEST = -42;
const NORTH = -30;
const CYAN = 'neon_cyan';
const PINK = 'neon_pink';
const SUN = 'neon_yellow';
const IVORY = 'white_concrete';
const INK = 'blue_concrete';
const DARK = 'black_concrete';
const AQUA = 'cyan_concrete';
const CORAL = 'pink_concrete';
const DECK = 'teak';
export const pierPoint = (x: number, z: number, y = 0) => ({ x: OX + x + .5, y: FLOOR + y, z: OZ + z + .5 });
const spot = pierPoint;
export const AXLE = spot(0, -39, 23);

// All the pier furniture uses coordinates relative to the planks.
const bp = new Blueprint({ x: OX - 46, y: FLOOR - 4, z: OZ - 48 }, { x: 93, y: 32, z: 84 });
const pier = new Place(bp, OX, OZ);
const set = (x: number, y: number, z: number, block: BlockRef) => pier.set(x, FLOOR + y, z, block);
const fill = (x: number, y: number, z: number, x1: number, y1: number, z1: number, block: Fill) =>
  pier.fill({ x, y: FLOOR + y, z }, { x: x1, y: FLOOR + y1, z: z1 }, block);

/** Water is one block below the deck. A separate, shallow blueprint keeps all the empty sky cheap. */
function ocean() {
  const r = 192;
  const sea = new Blueprint({ x: OX - r, y: 60, z: OZ - r }, { x: 2 * r, y: 4, z: 2 * r });
  for (const [y, block] of ['blue_concrete', 'water', 'water', 'air'].entries()) {
    sea.fill({ x: OX - r, y: 60 + y, z: OZ - r }, { x: OX + r - 1, y: 60 + y, z: OZ + r - 1 }, block);
  }
  return sea;
}

/** A second strip of beachfront in the distance. Layered terraces with strips of light. */
function waterfront(side: number) {
  const x0 = side * 103;
  const city = new Blueprint({ x: OX + x0 - 20, y: FLOOR - 1, z: OZ - 86 }, { x: 41, y: 55, z: 172 });
  const plot = new Place(city, OX + x0, OZ);
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, block: BlockRef) =>
    plot.fill({ x, y: FLOOR + y, z }, { x: x + w - 1, y: FLOOR + y + h - 1, z: z + d - 1 }, block);
  box(-19, -1, -85, 39, 1, 170, 'sandstone');
  for (let i = 0; i < 9; i++) {
    const z = -80 + i * 18;
    const x = -7 + Math.floor(hash(i, side) * 11);
    const h = 10 + Math.floor(hash(side, i + 14) * 12) * 3;
    const stucco = [IVORY, 'light_blue_concrete', CORAL, 'purple_concrete'][i % 4];
    box(x, 0, z, 12, h, 13, stucco);
    for (let y = 3; y < h - 2; y += 3) {
      box(x + (side < 0 ? 12 : -1), y, z, 1, 2, 13, INK);
      box(x + (side < 0 ? 12 : -2), y - 1, z - 1, 2, 1, 15, IVORY);
      for (let j = 1; j < 12; j += 3) {
        box(x + (side < 0 ? 12 : -1), y, z + j, 1, 2, 1, hash(i * 19 + j, y) < .16 ? SUN : AQUA);
      }
    }
    box(x - 1, h, z - 1, 14, 1, 15, i % 2 ? PINK : CYAN);
    box(x + 2, h + 1, z + 3, 7, 2, 7, stucco);
    if (i % 3 === 1) box(x + 5, h + 3, z + 5, 1, 5, 1, SUN);
    palm(plot, -16 * side, z, 10 + i % 4, [-side, 1], FLOOR);
  }
  return city;
}

/** A lit sign legible from the front, facing either side of the boardwalk. */
function marquee(text: string, x: number, y: number, z: number, side: number, light: string) {
  const rows = layout(text, FONT);
  const half = Math.floor(rows[0].length / 2);
  fill(x - half - 1, y - 1, z - side, x + half + 1, y + 5, z - side, DARK);
  for (const h of [y - 1, y + 5]) {
    fill(x - half - 1, h, z, x + half + 1, h, z, (x) => x % 2 === 0 ? SUN : 'gilt');
  }
  sprite(pier, rows, { X: light }, (u, v) => ({ x: x + side * (u - half), y: FLOOR + y + v, z }));
}

function boardwalk() {
  fill(WEST, -2, NORTH, -WEST, -2, -NORTH, 'spruce_planks');
  fill(WEST, -1, NORTH, -WEST, -1, -NORTH, (x, _y, z) => {
    const d = Math.hypot(x, z);
    if (d < 9) {
      if (d >= 8 || d <= 2.6) return IVORY;
      return Math.cos(Math.atan2(z, x) * 12) < 0 ? 'orange_concrete' : 'yellow_concrete';
    }
    if (Math.abs(z) === 6 || Math.abs(x) === 30) return AQUA;
    if (Math.abs(z) === 7 || Math.abs(x) === 31) return IVORY;
    return x % 8 === 0 ? 'oak_planks' : DECK;
  });
  for (const s of [-1, 1]) {
    fill(WEST, 0, s * 30, -WEST, 0, s * 30, 'rail');
    fill(s * 42, 0, NORTH, s * 42, 0, -NORTH, 'rail');
    for (let x = -40; x <= 40; x += 8) {
      fill(x, -4, s * 30, x, 1, s * 30, 'spruce_planks');
      set(x, 2, s * 30, 'sea_lantern');
      if (x % 16 === 0) set(x, 1, s * 29, s === 1 ? 'lifebuoy[facing=north]' : 'lifebuoy[facing=south]');
    }
    for (let z = -24; z <= 24; z += 8) {
      fill(s * 42, -4, z, s * 42, 1, z, 'spruce_planks');
      set(s * 42, 2, z, SUN);
    }
  }
}

function planter(x: number, z: number, height: number) {
  fill(x - 1, 0, z - 1, x + 1, 0, z + 1, 'sandstone');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) set(x + sx, 1, z + sz, 'birch_leaves');
  palm(pier, x, z, height, [x > 0 ? 1 : -1, z > 0 ? 1 : -1], FLOOR + 1);
}

/** Two open, striped kiosks with counter windows, slush dispensers and big ice cream signs. */
function treats(x: number, color: string, glow: string) {
  const z = -12;
  fill(x - 6, -1, z - 4, x + 6, -1, z + 4, (x, _y, z) => (x + z) % 2 ? color : IVORY);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) fill(x + 6 * s, 0, z + 4 * t, x + 6 * s, 4, z + 4 * t, IVORY);
    fill(x - 5, 0, z + 4 * s, x + 5, 0, z + 4 * s, color);
    fill(x - 5, 1, z + 4 * s, x + 5, 1, z + 4 * s, slab('birch'));
    fill(x + 6 * s, 0, z - 3, x + 6 * s, 3, z + 3, IVORY);
    fill(x + 6 * s, 0, z - 1, x + 6 * s, 2, z + 1, 'air');
    fill(x + 6 * s, 2, z - 3, x + 6 * s, 2, z - 2, 'menu_board[facing=' + (s === 1 ? 'east' : 'west') + ']');
    for (let i = -5; i <= 5; i++) set(x + i, 3, z + 5 * s, Math.floor((i + 6) / 2) % 2 ? color : IVORY);
    fill(x + 4 * s, 0, z + 3, x + 4 * s, 2, z + 3, 'iron_block');
    set(x + 4 * s, 2, z + 3, glow);
    set(x + 2 * s, 3, z, 'sea_lantern');
  }
  fill(x - 7, 4, z - 5, x + 7, 4, z + 5, (i) => Math.floor((i + 8) / 2) % 2 ? color : IVORY);
  fill(x - 6, 5, z - 4, x + 6, 5, z + 4, color);
  fill(x - 7, 4, z + 5, x + 7, 4, z + 5, glow);
  const cone = [
    '....RR...', '...XRRX..', '..XWXXX..', '.XXXYXXX.', '.YXXXPXX.', 'XXXPXXXYX',
    '.WWWWWWW.', '..YTYTY..', '...TYT...', '...YTY...', '....T....',
  ];
  for (let i = -1; i <= 1; i++) sprite(pier, cone, {
    X: i === 0 ? color : glow, R: 'neon_red', W: IVORY, Y: 'yellow_concrete', T: 'sandstone', P: color === AQUA ? PINK : CYAN,
  }, (u, v) => ({ x: x + u - 4, y: FLOOR + 6 + v, z: z + i }));
}

// Two-player racing cabinets. Fine details like the joystick are client scenery.
export const RACING_GAMES = [-10, -7, 5, 8];
function cabinet(x: number, z: number, front: 'north' | 'south', stripe: string) {
  const s = front === 'north' ? -1 : 1;
  fill(x, 0, z, x + 1, 2, z, DARK);
  for (let i = x; i <= x + 1; i++) {
    set(i, 1, z, 'arcade_screen');
    set(i, 2, z, i === x ? stripe : 'purple_concrete');
    set(i, 0, z + s, DARK);
  }
}

function arcade() {
  fill(-16, -1, 12, 16, -1, 25, (x, _y, z) => (Math.floor(x / 2) + Math.floor(z / 2)) % 2 ? DARK : INK);
  fill(-16, 0, 12, 16, 3, 25, (x, y, z) => {
    if (Math.abs(x) === 16) return z >= 17 && z <= 20 ? 'air' : z % 4 ? AQUA : IVORY;
    if (z !== 12 && z !== 25) return 'air';
    if (Math.abs(x) < 3 || Math.abs(Math.abs(x) - 12) < 2) return 'air';
    return y === FLOOR ? CORAL : Math.abs(x) % 5 ? 'yacht_glass' : IVORY;
  });
  // Balcony with canopy and two wide stairs. A break in the front rail is a drop into the plaza.
  fill(-16, 4, 9, 16, 4, 25, (_x, _y, z) => z === 9 ? PINK : z < 15 ? 'teak_deck' : 'purple_concrete');
  for (const x of [-14, -6, 6, 14]) {
    fill(x, 5, 15, x, 9, 15, IVORY);
    fill(x, 0, 10, x, 3, 10, CORAL);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = (21 - i) * s;
      if (i) fill(x, 0, 9, x, i - 1, 12, IVORY);
      fill(x, i, 9, x, i, 12, stairs('teak', s === 1 ? 'west' : 'east'));
    }
    fill(s * 16, 5, 9, s * 3, 5, 9, 'rail');
    fill(s * 16, 5, 13, s * 16, 8, 25, CORAL);
    fill(s * 14, 5, 17, s * 14, 6, 22, 'sofa[facing=' + (s > 0 ? 'west' : 'east') + ']');

    fill(s * 3, 3, 13, s * 3, 3, 24, CYAN);
    fill(s * 12, 3, 13, s * 12, 3, 24, PINK);
    fill(s * 7, 5, 18, s * 8, 5, 20, AQUA);
    set(s * 7, 6, 19, 'sea_lantern');
  }
  for (const x of RACING_GAMES) for (const z of [15, 22]) {
    cabinet(x, z, z === 15 ? 'south' : 'north', x % 2 ? PINK : CYAN);
  }
  fill(-16, 5, 25, 16, 8, 25, (x, y) => y > FLOOR + 5 && x % 5 ? 'yacht_glass' : CORAL);
  fill(-17, 9, 14, 17, 9, 26, 'purple_concrete');
  fill(-17, 9, 14, 17, 9, 14, CYAN);
  fill(-14, 8, 21, 14, 8, 21, (x) => x % 4 === 0 ? 'sea_lantern' : 'purple_concrete');
  marquee('ARCADE', 0, 11, 15, -1, PINK);
  // A lit pixel heart on each end of the marquee.
  for (const x of [-15, 15]) sprite(pier, ['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..'], { X: PINK },
    (u, v) => ({ x: x - 2 + u, y: FLOOR + 11 + v, z: 16 }));
}

/** Midway railings, ticket windows and the supports for the rotating ride over the water. */
function midway() {
  for (const s of [-1, 1]) {
    for (const z of [-44, -34]) for (let i = 0; i <= 26; i++) {
      const x = s * Math.round((26 - i) / 2);
      fill(x - 1, i - 3, z - 1, x + 1, i - 3, z + 1, IVORY);
      set(x, i - 3, z + 2, i % 3 ? AQUA : CYAN);
    }
    const x = s * 8;
    fill(x - 2, 0, -25, x + 2, 3, -21, (u, y, z) => {
      if (y === FLOOR) return CORAL;
      if (y === FLOOR + 3) return z === -21 ? PINK : IVORY;
      return Math.abs(u - x) === 2 || z === -25 ? IVORY : 'yacht_glass';
    });
    fill(x - 3, 4, -26, x + 3, 4, -20, AQUA);
    fill(x - 1, 1, -25, x + 1, 2, -25, 'yacht_glass');
    fill(x - 2, 3, -25, x + 2, 3, -25, PINK);
    set(x, 2, -23, 'sea_lantern');
    set(x, 5, -23, 'sea_lantern');
    fill(x, 5, -24, x, 8, -24, AQUA);
    fill(x + 2 * s, 0, -18, x + 8 * s, 0, -18, 'rail');
    fill(18 * s, 0, -26, 25 * s, 0, -26, 'sofa[facing=south]');
  }
  fill(0, 23, -46, 0, 23, -32, 'iron_block');
  fill(-2, 21, -32, 2, 25, -32, PINK);
  fill(-1, 22, -31, 1, 24, -31, SUN);
  fill(-11, 8, -24, 11, 8, -24, AQUA);
  marquee('PIER', 0, 9, -23, 1, CYAN);
}

function furniture() {
  for (const s of [-1, 1]) {
    // Chunky stalls and parasols split up the long views down the planks.
    for (const z of [-17, 17]) {
      const x = 30 * s;
      const glow = s === 1 ? PINK : CYAN;
      const color = s === 1 ? CORAL : AQUA;
      fill(x - 3, 0, z - 3, x + 3, 0, z + 3, color);
      fill(x - 3, 1, z - 3, x + 3, 1, z + 3, IVORY);
      for (const dx of [-2, 2]) for (const dz of [-2, 2]) fill(x + dx, 2, z + dz, x + dx, 4, z + dz, 'bamboo_pole');
      fill(x - 4, 4, z - 4, x + 4, 4, z + 4, (u) => Math.abs(u) % 2 ? IVORY : color);
      fill(x - 3, 5, z - 3, x + 3, 5, z + 3, color);
      fill(x - 4, 4, z - 4, x + 4, 4, z - 4, glow);
      set(x, 3, z, SUN);
    }
    planter(s * 10, -5, 14);
    planter(s * 11, 6, 12);
    planter(s * 22, -23, 13);
    planter(s * 24, 21, 14);
    planter(s * 38, -22, 12);
    planter(s * 38, 22, 12);
    // Spawn cover, ice chests and low benches.
    for (const z of [-7, 7]) {
      fill(s * 34, 0, z - 2, s * 34, 2, z + 2, (_x, y) => y === FLOOR + 1 ? 'siding_green' : IVORY);
      set(s * 35, 1, z, 'lifebuoy[facing=' + (s === 1 ? 'east' : 'west') + ']');
      fill(s * 26, 0, z - 1, s * 27, 1, z + 1, 'siding_yellow');
    }
    fill(31 * s, 0, -2, 32 * s, 2, 2, AQUA);
    fill(31 * s, 3, -2, 32 * s, 3, 2, CYAN);
    fill(s * 20, 0, 1, s * 23, 0, 3, 'siding_green');
    fill(s * 20, 1, 1, s * 23, 1, 3, slab('birch'));
    // Chilled drink stands with a cream stripe that matches the concessions opposite.
    fill(s * 13, 0, -1, s * 14, 1, -1, s === 1 ? CORAL : AQUA);
    fill(s * 13, 2, -1, s * 14, 2, -1, IVORY);
    set(s * 13, 1, 0, 'menu_board[facing=south]');
    fill(s * 6, 0, -8, s * 6, 1, -5, AQUA);
    fill(s * 4, 0, 5, s * 8, 0, 5, 'sofa[facing=north]');
    fill(s * 6, 0, -15, s * 8, 1, -14, s === 1 ? CORAL : AQUA);
    fill(s * 6, 1, -15, s * 8, 1, -14, IVORY);
    fill(25 * s, 0, 23, 30 * s, 0, 23, 'rail');
  }
  // A row of lanterns curves between the kiosks, above head height.
  for (let x = -13; x <= 13; x++) {
    const y = Math.round(x * x / 52) + 6;
    set(x, y, -10, 'bamboo_pole[axis=x]');
    if (x % 3 === 0) set(x, y - 1, -10, x % 2 ? PINK : SUN);
  }
  for (const x of [-13, 13]) fill(x, 5, -10, x, 9, -10, 'iron_block');
}

function build() {
  boardwalk();
  arcade();
  midway();
  treats(-19, AQUA, CYAN);
  treats(19, CORAL, PINK);
  furniture();
  return bp;
}

const spawn = (x: number, z: number, y = 0) => spawnAt(OX + x, FLOOR + y, OZ + z, OX, OZ);
const side = (s: number) => [-13, -4, 4, 13, 0, 24].map((z, i) => spawn(s * (i % 2 ? 37 : 39), z));
const teams: MapSpec['teams'] = [side(-1), side(1)];

export const PIER: MapSpec = {
  id: 'pier',
  name: 'Neon Pier',
  blurb: 'Seaside midway and a two-storey arcade',
  time: 0.745,
  floorY: FLOOR,
  structures: [ocean(), build(), waterfront(1), waterfront(-1)],
  terraform: [],
  bounds: { min: { x: OX + WEST, y: FLOOR - 2, z: OZ + NORTH }, max: { x: OX - WEST, y: FLOOR + 18, z: OZ - NORTH } },
  sea: FLOOR - .6,
  home: spawn(0, 11, 5),
  overview: { position: { x: OX + 42, y: FLOOR + 36, z: OZ + 52 }, target: { x: OX, y: FLOOR + 7, z: OZ - 6 } },
  teams,
  spawns: [
    ...[-1, 1].flatMap((s) => [spawn(s * 39, 0), spawn(s * 36, 18), spawn(s * 39, -15), spawn(s * 26, -25), spawn(s * 21, 26), spawn(s * 24, -2), spawn(s * 13, 22, 5)]),
    spawn(0, 27), spawn(1, -28), spawn(0, 19), spawn(0, -10),
  ],
  bomb: {
    attack: teams[0], defend: teams[1],
    sites: [
      { name: 'A', label: 'the ticket gates', at: spot(1, -23), radius: 3 },
      { name: 'B', label: 'the arcade', at: spot(-1, 19), radius: 3 },
    ],
  },
  zones: [
    { label: 'Sun plaza', at: spot(0, 0) },
    { label: 'Arcade', at: spot(0, 19) },
    { label: 'Midway', at: spot(-20, -21) },
    { label: 'Balcony', at: spot(0, 15, 5) },
    { label: 'Ticket gates', at: spot(0, -23) },
  ],
  hotspots: [spot(0, 0), spot(0, 19), spot(0, 15, 5), spot(0, -23), spot(20, -12), spot(-20, -12), spot(26, 12), spot(-26, 12), spot(9, -10), spot(-9, -10)],
};
