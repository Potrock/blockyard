import type { MeshData } from '@platform/client';
import { parkLimbs, parkPalette } from '@platform/art';
import { course, Surf, type Tree } from '../course';
import { WINDS } from '../course/wind';
import { BASE, CHUNK, CUP_DEPTH, CUP_R, PIN_HEIGHT, mulberry, noise2 } from '../scale';

/**
 * One square of the course (`CHUNK` blocks a side) as an indexed mesh, made from the same landscape
 * the ball rolls on: rolling turf (a vertex a block, shaded by its slope), painted four texels a
 * block and filtered smooth (fairways mown in stripes, greens cut in diamonds, a darker collar,
 * raked bunkers damp at the lip, the cart path, hollows shaded, grain in everything, soft edges
 * between them), its trees (layered voxel crowns with seasonal colour), its cup (a round hole
 * with a liner) and its tee markers. Plain code: it runs in a worker (`terrain-worker.ts`), off
 * the game's thread. The flagstick and its flag are a model of their own (`flagMesh`), so a
 * screen can take the pin out.
 */

const TEX = 4;
const TW = CHUNK * TEX;
/**
 * Under the painted ground: its last row repeated (so smooth filtering at the chunk's edge meets
 * grass, not the palette), then the palette rows, solid colours for trees, the cup, the flag.
 */
const PAD = 8;
const PAL_ROWS = 16;
const TH = TW + PAD + PAL_ROWS;

type RGB = [number, number, number];

const PALETTE: Record<string, RGB> = {
  gold: [251, 188, 68],
  club: [17, 73, 65],
  rush: [131, 161, 45],
  pond: [85, 173, 93],
  bud: [255, 178, 170],
  liner: [236, 236, 230],
  hole: [34, 32, 28],
  pole: [244, 244, 236],
  flag: [220, 44, 38],
  flag_dark: [180, 32, 30],
  marker_white: [240, 240, 240],
  marker_red: [214, 50, 44],
};
for (const [species, tones] of Object.entries(parkPalette)) {
  tones.forEach((color, i) => {
    const hex = parseInt(color.slice(1), 16);
    PALETTE[species + i] = [hex >> 16, (hex >> 8) & 255, hex & 255];
  });
}
const PAL_NAMES = Object.keys(PALETTE);
const palUV = (name: string): [number, number] => {
  const i = PAL_NAMES.indexOf(name);
  const cx = (i % 32) * 8 + 4;
  const cy = TW + PAD + Math.floor(i / 32) * 8 + 4;
  return [cx / TW, cy / TH];
};

// ---------------------------------------------------------------------------------------------
// The ground's colours
// ---------------------------------------------------------------------------------------------

const BASES: Record<Surf, RGB> = {
  [Surf.Out]: [61, 125, 66],
  [Surf.Rough]: [80, 145, 64],
  [Surf.Deep]: [55, 120, 62],
  [Surf.Fairway]: [119, 184, 62],
  [Surf.Fringe]: [92, 166, 62],
  [Surf.Green]: [116, 192, 80],
  [Surf.Tee]: [108, 180, 70],
  [Surf.Sand]: [255, 212, 139],
  [Surf.Water]: [45, 132, 130],
  [Surf.Path]: [209, 172, 124],
};

/** White noise per texel (four a block): grain. */
function grain(x: number, z: number, seed: number): number {
  let n = Math.imul(Math.floor(x * 4) + seed * 131, 374761393) ^ Math.imul(Math.floor(z * 4) - seed * 71, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

/**
 * The colour of the ground of one kind at a point: `v` / `u` along and across its hole (for the
 * mowing), `edge` how near another kind of ground (0 in the middle of it, up to 1 at its edge),
 * `ao` how much of a hollow it's in (shaded) or a crest (lit).
 */
function groundColor(x: number, z: number, surf: Surf, v: number, u: number, edge: number, ao: number, out: RGB): RGB {
  const b = BASES[surf];
  let k = 1;
  let warm = 0;
  switch (surf) {
    case Surf.Fairway: {
      // Mown in stripes across the line of play, a fainter cut along it, grain in the grass.
      const stripe = Math.floor(v / 5) % 2 === 0 ? 0.93 : 1.04;
      const cross = Math.floor(u / 6) % 2 === 0 ? 0.99 : 1.01;
      k = stripe * cross + noise2(x / 7, z / 7, 5) * 0.03 + grain(x, z, 1) * 0.025;
      break;
    }
    case Surf.Green: {
      // Cut in diamonds, fine and even.
      const d = (Math.floor((v + u) / 2.2) + Math.floor((v - u) / 2.2)) % 2 === 0 ? 0.965 : 1.03;
      k = d + noise2(x * 0.8, z * 0.8, 7) * 0.012 + grain(x, z, 2) * 0.012;
      break;
    }
    case Surf.Fringe:
      // The collar: a little longer, a shade darker.
      k = 0.98 + noise2(x / 1.5, z / 1.5, 8) * 0.025 + grain(x, z, 3) * 0.03;
      break;
    case Surf.Tee:
      k = (Math.floor(v / 1.8) % 2 === 0 ? 0.97 : 1.03) + grain(x, z, 4) * 0.02;
      break;
    case Surf.Sand: {
      // Raked in long sweeps, gritty, damp and shadowed where it meets the grass.
      const a = noise2(x / 12, z / 12, 14) * 1.5;
      const rake = Math.sin((x * Math.cos(a) + z * Math.sin(a)) * 7) * 0.025;
      k = 1 + rake + grain(x, z, 5) * 0.06 + noise2(x / 3, z / 3, 10) * 0.03 - edge * 0.14;
      break;
    }
    case Surf.Path:
      k = 1 + grain(x, z, 6) * 0.038 + noise2(x * 0.5, z * 0.5, 11) * 0.032 - edge * 0.16;
      if (Math.floor(v * 6) % 7 === 0) k *= 0.91;
      break;
    case Surf.Water:
      k = 1 + noise2(x / 2, z / 2, 15) * 0.08;
      break;
    default: {
      // Rough and the plain: clumps, patches going yellow, a flower now and then.
      const clump = noise2(x / 1.3, z / 1.3, 4) * 0.08 + noise2(x / 5, z / 5, 6) * 0.06 + noise2(x / 23, z / 23, 12) * 0.06;
      k = 1 + clump + grain(x, z, 7) * 0.07;
      warm = Math.max(0, noise2(x / 17, z / 17, 16)) * 0.35;
      const f = grain(x, z, 8);
      if (f > 0.994 && surf !== Surf.Rough) {
        const y = grain(x, z, 9) > 0 ? [236, 226, 120] : [238, 238, 232];
        out[0] = y[0];
        out[1] = y[1];
        out[2] = y[2];
        return out;
      }
    }
  }
  // Hollows darker, crests a touch lighter.
  k *= 1 - Math.max(-0.07, Math.min(0.2, ao));
  const r = b[0] + (150 - b[0]) * warm * 0.5;
  const g = b[1] + (150 - b[1]) * warm * 0.2;
  const bl = b[2] + (70 - b[2]) * warm * 0.4;
  out[0] = Math.max(0, Math.min(255, r * k));
  out[1] = Math.max(0, Math.min(255, g * k));
  out[2] = Math.max(0, Math.min(255, bl * k));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------

class Mesh {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  constructor(
    readonly ox: number,
    readonly oy: number,
    readonly oz: number,
  ) {}

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.pos.push(x - this.ox, y - this.oy, z - this.oz);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** A flat triangle (its own normal), front face counter-clockwise, coloured from the palette. */
  tri(a: number[], b: number[], c: number[], uv: [number, number]) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz, uv[0], uv[1]);
    this.vert(b[0], b[1], b[2], nx, ny, nz, uv[0], uv[1]);
    this.vert(c[0], c[1], c[2], nx, ny, nz, uv[0], uv[1]);
    this.idx.push(i, i + 1, i + 2);
  }
}

/** Where a point of the ground falls in the chunk's texture. */
const groundUV = (x: number, z: number, x0: number, z0: number): [number, number] => [(x - x0) / CHUNK, ((z - z0) / CHUNK) * (TW / TH)];

function buildGround(m: Mesh, x0: number, z0: number, shaped: boolean, cup: { x: number; z: number } | null) {
  const n = shaped ? CHUNK : 1;
  const step = CHUNK / n;
  // Heights on the grid, a ring beyond the edges for the normals.
  const H = new Float64Array((n + 3) * (n + 3));
  const at = (i: number, j: number) => H[(j + 1) * (n + 3) + (i + 1)];
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) H[(j + 1) * (n + 3) + (i + 1)] = shaped ? course.height(x0 + i * step, z0 + j * step) : BASE;
  const base = m.pos.length / 3;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * step);
      const dz = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
      const l = Math.hypot(dx, 1, dz);
      const x = x0 + i * step;
      const z = z0 + j * step;
      const [u, v] = groundUV(x, z, x0, z0);
      m.vert(x, at(i, j), z, -dx / l, 1 / l, -dz / l, u, v);
    }
  const cupCell = cup ? { i: Math.floor(cup.x) - x0, j: Math.floor(cup.z) - z0 } : null;
  const w = n + 1;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (cupCell && i === cupCell.i && j === cupCell.j) continue;
      const a = base + j * w + i;
      const b = a + 1;
      const c = a + w;
      const d = c + 1;
      // (x, z), (x, z + 1), (x + 1, z) faces up counter-clockwise; then the other half.
      m.idx.push(a, c, b, b, c, d);
    }
  if (cup && cupCell) buildCup(m, x0, z0, cup, cupCell, at);
}

/** The cup: the green round it down to a ring, the liner, the bottom (the flagstick is `flagMesh`). */
function buildCup(m: Mesh, x0: number, z0: number, cup: { x: number; z: number }, cell: { i: number; j: number }, at: (i: number, j: number) => number) {
  const N = 24;
  const cx = cup.x;
  const cz = cup.z;
  const top = course.height(cx, cz);
  // The cell's corners, for the height of its edges (so it meets its neighbours exactly).
  const h00 = at(cell.i, cell.j);
  const h10 = at(cell.i + 1, cell.j);
  const h01 = at(cell.i, cell.j + 1);
  const h11 = at(cell.i + 1, cell.j + 1);
  const edgeY = (fx: number, fz: number) => h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
  const cellX = x0 + cell.i;
  const cellZ = z0 + cell.j;
  const outer: number[][] = [];
  const ring: number[][] = [];
  for (let k = 0; k < N; k++) {
    const a = Math.PI / 4 + (k * Math.PI * 2) / N;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 0.5 / Math.max(Math.abs(c), Math.abs(s));
    const ox = cx + c * e;
    const oz = cz + s * e;
    outer.push([ox, edgeY(ox - cellX, oz - cellZ), oz]);
    const rx = cx + c * CUP_R;
    const rz = cz + s * CUP_R;
    ring.push([rx, course.height(rx, rz), rz]);
  }
  // The green between the cell's edge and the hole, smooth-shaded like the rest.
  const vtx = (p: number[]) => {
    const s = course.slope(p[0], p[2]);
    const l = Math.hypot(s.x, 1, s.z);
    const [u, v] = groundUV(p[0], p[2], x0, z0);
    return m.vert(p[0], p[1], p[2], -s.x / l, 1 / l, -s.z / l, u, v);
  };
  const o = outer.map(vtx);
  const r = ring.map(vtx);
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    // Each quad between the edge and the ring, its faces up.
    m.idx.push(o[k], r[k], o[k1], o[k1], r[k], r[k1]);
  }
  // The liner: white at the lip, dark below; facing in.
  const liner = palUV('liner');
  const hole = palUV('hole');
  const lip = 0.06;
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    const a = ring[k];
    const b = ring[k1];
    const a1 = [a[0], a[1] - lip, a[2]];
    const b1 = [b[0], b[1] - lip, b[2]];
    const a2 = [a[0], top - CUP_DEPTH, a[2]];
    const b2 = [b[0], top - CUP_DEPTH, b[2]];
    // Facing in, toward the middle (seen from above and inside).
    m.tri(a, a1, b, liner);
    m.tri(b, a1, b1, liner);
    m.tri(a1, a2, b1, hole);
    m.tri(b1, a2, b2, hole);
  }
  // Its bottom.
  const bottom = [cx, top - CUP_DEPTH, cz];
  for (let k = 0; k < N; k++) {
    const k1 = (k + 1) % N;
    m.tri(bottom, [ring[k1][0], top - CUP_DEPTH, ring[k1][2]], [ring[k][0], top - CUP_DEPTH, ring[k][2]], hole);
  }
}

/** The flagstick's colours: its own little texture (a block of each), and where each is in it. */
const FLAG_COLOURS = ['pole', 'flag', 'flag_dark'];
const flagUV = (name: string): [number, number] => [(FLAG_COLOURS.indexOf(name) + 0.5) / FLAG_COLOURS.length, 0.5];

/**
 * A hole's flagstick and its flag, flying downwind: a model of its own (not part of the green's
 * square), so a screen can take it out while its golfer putts. Its origin is the cup's middle at
 * the world's base height.
 */
export function flagMesh(hole: number): MeshData {
  const pin = course.holes[hole].green.pin;
  const m = new Mesh(pin.x, BASE, pin.z);
  buildFlag(m, hole, pin.x, pin.z);
  const px = new Uint8Array(FLAG_COLOURS.length * 8 * 8 * 4).fill(255);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < FLAG_COLOURS.length * 8; x++) px.set(PALETTE[FLAG_COLOURS[Math.floor(x / 8)]], (y * FLAG_COLOURS.length * 8 + x) * 4);
  return mesh(m, FLAG_COLOURS.length * 8, 8, px);
}

function buildFlag(m: Mesh, hi: number, cx: number, cz: number) {
  const top = course.height(cx, cz);
  // The flagstick, standing in the middle of the cup.
  prism(m, cx, top - CUP_DEPTH, cz, 0.03, 0.03, CUP_DEPTH + PIN_HEIGHT, 6, flagUV('pole'));
  // The flag, flying downwind from the top (both sides).
  const w = WINDS[hi];
  const wl = Math.hypot(w.x, w.z);
  const fx = wl > 0.3 ? w.x / wl : 1;
  const fz = wl > 0.3 ? w.z / wl : 0;
  const yTop = top + PIN_HEIGHT - 0.02;
  const pts: number[][] = [];
  for (let s = 0; s <= 3; s++) {
    const d = 0.03 + (s / 3) * 0.85;
    const ripple = Math.sin(s * 1.9) * 0.05 * (s / 3);
    const px = cx + fx * d - fz * ripple;
    const pz = cz + fz * d + fx * ripple;
    const droop = (s / 3) * 0.08 * (1 - Math.min(1, wl / 6));
    pts.push([px, yTop - droop, pz], [px, yTop - 0.55 - droop, pz]);
  }
  for (let s = 0; s < 3; s++) {
    const [a, b, c, d] = [pts[s * 2], pts[s * 2 + 1], pts[s * 2 + 2], pts[s * 2 + 3]];
    const col = flagUV(s % 2 ? 'flag_dark' : 'flag');
    m.tri(a, b, c, col);
    m.tri(c, b, d, col);
    m.tri(a, c, b, col);
    m.tri(c, d, b, col);
  }
}

/** An upright prism (a trunk, a pole): `sides` faces, tapering from r0 to r1. */
function prism(m: Mesh, x: number, y: number, z: number, r0: number, r1: number, height: number, sides: number, uv: [number, number]) {
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * Math.PI * 2;
    const a1 = ((k + 1) / sides) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0];
    const p1 = [x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0];
    const q0 = [x + Math.cos(a0) * r1, y + height, z + Math.sin(a0) * r1];
    const q1 = [x + Math.cos(a1) * r1, y + height, z + Math.sin(a1) * r1];
    // Its faces outward.
    m.tri(p0, q0, p1, uv);
    m.tri(p1, q0, q1, uv);
  }
}

/** Keep a whole grove in the ground mesh. Each side has four indexed
 * vertices, with a texel of padding against the neighbouring palette swatch. */
const sides = [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const;
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
function parkBox(m: Mesh, x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
  const at = [x, y, z], r = [w, h, d];
  const [u, v] = palUV(color);
  const point = [0, 0, 0];
  for (const [n, i, j] of sides) for (let sign = -1; sign <= 1; sign += 2) {
    point[n] = at[n] + r[n] * sign;
    const first = m.pos.length / 3;
    for (const [a, b] of corners) {
      point[i] = at[i] + a * r[i] * sign;
      point[j] = at[j] + b * r[j];
      m.vert(point[0], point[1], point[2], n === 0 ? sign : 0, n === 1 ? sign : 0, n === 2 ? sign : 0, u + a * 3 / TW, v + b * 3 / TH);
    }
    m.idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
}

function buildTree(m: Mesh, t: Tree, seed: number) {
  const rnd = mulberry(seed);
  const tint = rnd();
  const species = t.kind === 'birch' && tint < 0.35 ? 'blossom' : t.kind === 'oak' && tint < 0.106 ? 'maple' : t.kind;
  for (const p of parkLimbs({ species, seed, center: t.cy, height: t.h, radius: t.r })) {
    parkBox(m, t.x + p.x, t.base + p.y, t.z + p.z, p.w, p.h, p.d, species + p.tone);
  }
  if (rnd() < 0.32) {
    const offset = rnd() > 0.5 ? 1 : -1;
    parkBox(m, t.x + 0.72 * offset, t.base + 0.26, t.z, 0.66, 0.46, 0.74, 'oak1');
    parkBox(m, t.x + 0.96 * offset, t.base + 0.49, t.z - 0.26, 0.52, 0.4, 0.58, 'oak2');
    parkBox(m, t.x + 0.54 * offset, t.base + 0.79, t.z + 0.3, 0.24, 0.17, 0.23, 'blossom2');
  }
}

const numbers = [0b111101101101111, 0b010110010010111, 0b111001111100111, 0b111001111001111, 0b101101111001001,
  0b111100111001111, 0b111100111101111, 0b111001010010010, 0b111101111101111, 0b111101111001111];

/** Framed hole numbers with groundcover, seated just off the tee. */
function numberBoard(m: Mesh, index: number, x: number, z: number, heading: number) {
  const y = course.height(x, z);
  const box = (dx: number, dy: number, dz: number, w: number, h: number, d: number, c: string) => {
    const east = Math.sin(heading), south = Math.cos(heading);
    if (Math.abs(east) > Math.abs(south)) {
      const sign = Math.sign(east);
      parkBox(m, x + sign * dz, y + dy, z - sign * dx, d, h, w, c);
    } else {
      const sign = Math.sign(south);
      parkBox(m, x + sign * dx, y + dy, z + sign * dz, w, h, d, c);
    }
  };
  for (const side of [-1, 1]) {
    box(0.48 * side, 0.67, 0, 0.078, 0.95, 0.08, 'oak0');
    box(0.48 * side, 1.62, 0, 0.097, 0.052, 0.09, 'gold');
  }
  box(0, 1.03, 0, 0.71, 0.48, 0.11, 'gold');
  box(0, 1.03, 0, 0.66, 0.432, 0.124, 'club');
  box(0, 1.52, 0, 0.79, 0.044, 0.18, 'oak0');
  const digits = String(index + 1);
  for (let i = 0; i < digits.length; i++) {
    const offset = (i - 0.5 * (digits.length - 1)) * 0.48;
    const glyph = numbers[+digits[i]];
    for (let j = 0; j < 15; j++) if (glyph & (1 << (14 - j))) {
      box(offset + (j % 3 - 1) * 0.11, 1.03 + (2 - Math.floor(j / 3)) * 0.12, 0.129, 0.055, 0.059, 0.012, 'liner');
    }
  }
  box(0, 0.14, 0, 0.91, 0.25, 0.32, 'oak1');
  for (let n = -3; n <= 3; ++n) {
    box(n * 0.24, 0.38 + (n % 2 ? 0.056 : 0), 0.16 * Math.cos(n * 3.6), 0.125, 0.085, 0.145, n % 2 ? 'blossom2' : 'marker_white');
  }
}

// ---------------------------------------------------------------------------------------------
// Pictures and files
// ---------------------------------------------------------------------------------------------

// One synchronous painter per worker. Keep its sample grid between jobs.
// Only the finished pixels leave this thread.
const SPB = 2, BORDER = 4, N = CHUNK * SPB + BORDER * 2 + 1;
const at = (i: number) => (i - BORDER + 0.5) / SPB;
function grid() {
  const channel = () => new Float32Array(N * N);
  return { surf: new Uint8Array(N * N), vs: channel(), us: channel(), ys: channel(), edge: channel(), ao: channel() };
}
let scratch: ReturnType<typeof grid> | undefined;

function sampleGrid(x0: number, z0: number, { surf, vs, us, ys, edge, ao }: ReturnType<typeof grid>) {
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const g = course.ground(x0 + at(i), z0 + at(j));
      surf[k] = g.surf;
      vs[k] = g.v;
      us[k] = g.u;
      ys[k] = g.y;
    }
  for (let j = 2; j < N - 2; j++)
    for (let i = 2; i < N - 2; i++) {
      const k = j * N + i;
      let other = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (surf[k + dj * N + di] !== surf[k]) other++;
      edge[k] = Math.min(1, other / 8);
      ao[k] = ((ys[k - 2] + ys[k + 2] + ys[k - 2 * N] + ys[k + 2 * N]) / 4 - ys[k]) * 0.35;
    }

}

/** Broad canopy shade and contact near the trunk. Cross tile boundaries and
 * keep this under the live shadow pass so it works without shadow maps too. */
function treeShade(px: Uint8Array, x0: number, z0: number, width: number, density: number) {
  for (const tree of course.trees) {
    const x = tree.x - x0, z = tree.z - z0;
    if (x < -6 || x > CHUNK + 6 || z < -6 || z > CHUNK + 6) continue;
    const r = tree.r * 1.38;
    const left = Math.max(0, Math.floor((x - r - 1.5) * density));
    const right = Math.min(width, Math.ceil((x + r) * density));
    const top = Math.max(0, Math.floor((z - r - 1) * density));
    const bottom = Math.min(width, Math.ceil((z + r) * density));
    for (let j = top; j < bottom; j++) for (let i = left; i < right; i++) {
      const dx = (i + 0.5) / density - x, dz = (j + 0.5) / density - z;
      const root = Math.max(0, 1 - (dx * dx + dz * dz) * 0.7);
      const leaf = Math.max(0, 1 - ((dx + 1.3) ** 2 + (dz + 0.65) ** 2) / (r * r));
      const shade = 0.38 * root * root + 0.285 * leaf;
      const k = 4 * (j * width + i);
      px[k] *= 1 - shade * 1.12;
      px[k + 1] *= 1 - shade;
      px[k + 2] *= 1 - shade * 0.55;
    }
  }
}

function paint(x0: number, z0: number, shaped: boolean, scale: number): Uint8Array {
  const samples = scratch ??= grid();
  if (shaped) sampleGrid(x0, z0, samples);
  const { surf, vs, us, edge, ao } = samples;
  const width = TW / scale, density = TEX / scale;
  const px = new Uint8Array(width * (TH / scale) * 4).fill(255);
  const c: RGB = [0, 0, 0];
  const mix: RGB = [0, 0, 0];
  const ks = [0, 0, 0, 0], ws = [0, 0, 0, 0];
  for (let ty = 0; ty < width; ty++)
    for (let tx = 0; tx < width; tx++) {
      const x = x0 + (tx + 0.5) / density;
      const z = z0 + (ty + 0.5) / density;
      const k = (ty * width + tx) * 4;
      // In performance mode each texel falls exactly on a ground sample.
      // World-space geometry, slopes, painted boundaries and UVs stay fixed.
      if (!shaped || density === SPB) {
        if (shaped) {
          const i = (ty + BORDER) * N + tx + BORDER;
          groundColor(x, z, surf[i] as Surf, vs[i], us[i], edge[i], ao[i], c);
        } else groundColor(x, z, Surf.Out, 0, 0, 0, 0, c);
        px[k] = c[0];
        px[k + 1] = c[1];
        px[k + 2] = c[2];
        continue;
      }
      // The four samples round the texel, blended: colours meet softly at the edges of things.
      const fx = (x - x0) * SPB - 0.5 + BORDER;
      const fz = (z - z0) * SPB - 0.5 + BORDER;
      const i0 = Math.floor(fx);
      const j0 = Math.floor(fz);
      const ax = fx - i0;
      const az = fz - j0;
      const k00 = j0 * N + i0;
      ks[0] = k00;
      ks[1] = k00 + 1;
      ks[2] = k00 + N;
      ks[3] = k00 + N + 1;
      ws[0] = (1 - ax) * (1 - az);
      ws[1] = ax * (1 - az);
      ws[2] = (1 - ax) * az;
      ws[3] = ax * az;
      const e = ws[0] * edge[ks[0]] + ws[1] * edge[ks[1]] + ws[2] * edge[ks[2]] + ws[3] * edge[ks[3]];
      const o = ws[0] * ao[ks[0]] + ws[1] * ao[ks[1]] + ws[2] * ao[ks[2]] + ws[3] * ao[ks[3]];
      const v = ws[0] * vs[ks[0]] + ws[1] * vs[ks[1]] + ws[2] * vs[ks[2]] + ws[3] * vs[ks[3]];
      const u = ws[0] * us[ks[0]] + ws[1] * us[ks[1]] + ws[2] * us[ks[2]] + ws[3] * us[ks[3]];
      const s0 = surf[ks[0]];
      if (s0 === surf[ks[1]] && s0 === surf[ks[2]] && s0 === surf[ks[3]]) {
        groundColor(x, z, s0 as Surf, v, u, e, o, c);
        px[k] = c[0];
        px[k + 1] = c[1];
        px[k + 2] = c[2];
        continue;
      }
      mix[0] = mix[1] = mix[2] = 0;
      for (let n = 0; n < 4; n++) {
        if (ws[n] <= 0) continue;
        groundColor(x, z, surf[ks[n]] as Surf, vs[ks[n]], us[ks[n]], e, o, c);
        mix[0] += c[0] * ws[n];
        mix[1] += c[1] * ws[n];
        mix[2] += c[2] * ws[n];
      }
      px[k] = mix[0];
      px[k + 1] = mix[1];
      px[k + 2] = mix[2];
    }
  treeShade(px, x0, z0, width, density);
  for (let y = width; y < width + PAD / scale; y++) px.copyWithin(y * width * 4, (width - 1) * width * 4, width * width * 4);
  const cell = 8 / scale;
  PAL_NAMES.forEach((name, i) => {
    const col = PALETTE[name];
    const cx = (i % 32) * cell;
    const cy = width + PAD / scale + Math.floor(i / 32) * cell;
    for (let y = cy; y < cy + cell; y++)
      for (let x = cx; x < cx + cell; x++) {
        const k = (y * width + x) * 4;
        const leaf = /[123]$/.test(name);
        const shade = leaf ? grain(x, y, 4) * 0.13 + grain(x * 0.13, y * 0.13, 8) * 0.097 :
          name.endsWith('0') ? grain(x, y, 2) * 0.072 + grain(x, 0, 3) * 0.11 : 0;
        for (let j = 0; j < 3; j++) px[k + j] = Math.min(255, col[j] * (1 + shade));
      }
  });
  return px;
}

function mesh(m: Mesh, width: number, height: number, pixels: Uint8Array): MeshData {
  return {
    positions: new Float32Array(m.pos), normals: new Float32Array(m.nor), uvs: new Float32Array(m.uv),
    indices: m.pos.length > 65535 * 3 ? new Uint32Array(m.idx) : new Uint16Array(m.idx),
    width, height, pixels, smooth: true,
  };
}

/** A patch of ground with its trees, cup and tee markers, ready for client.scene.mesh. */
export function chunkMesh(x0: number, z0: number, shaped: boolean, lean = false): MeshData {
  const m = new Mesh(x0, BASE, z0);
  const pin = course.holes.map((h) => h.green.pin).find((p) => p.x >= x0 && p.x < x0 + CHUNK && p.z >= z0 && p.z < z0 + CHUNK) ?? null;
  buildGround(m, x0, z0, shaped, pin);
  for (const t of course.trees) if (t.x >= x0 && t.x < x0 + CHUNK && t.z >= z0 && t.z < z0 + CHUNK) buildTree(m, t, Math.floor(t.x * 131 + t.z * 7919));
  for (const h of course.holes) {
    const l = h.legs[0];
    const post = course.point(h.index, 3, -h.spec.path * 5.45);
    if (post.x >= x0 && post.x < x0 + CHUNK && post.z >= z0 && post.z < z0 + CHUNK) {
      numberBoard(m, h.index, post.x, post.z, h.tee.yaw);
    }
    for (const side of [-1, 1]) {
      const x = h.tee.x + l.dx * 2.5 - l.dz * side * 2.6;
      const z = h.tee.z + l.dz * 2.5 + l.dx * side * 2.6;
      if (x < x0 || x >= x0 + CHUNK || z < z0 || z >= z0 + CHUNK) continue;
      const y = course.height(x, z);
      parkBox(m, x, y + 0.07, z, 0.165, 0.085, 0.165, 'club');
      parkBox(m, x, y + 0.18, z, 0.158, 0.057, 0.158, h.par === 3 ? 'marker_red' : 'marker_white');
      parkBox(m, x, y + 0.24, z, 0.08, 0.01, 0.08, 'gold');
    }
  }
  const scale = lean ? 2 : 1;
  return mesh(m, TW / scale, TH / scale, paint(x0, z0, shaped, scale));
}

