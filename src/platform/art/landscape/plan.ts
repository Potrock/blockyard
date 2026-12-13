import { gradeSites, siteAt, onDeck, type AnchoredSite } from './sites';
import {
  defaults,
  groundKeys,
  indexOfCell,
  inside,
  landRadius as R,
  landSide as side,
  lowest,
  highest,
  pointOfCell,
  readBrush,
  readLandscape,
  seaSurface,
  type Brush,
  type Cell,
  type LandEdit,
  type LandRun,
  type Landscape,
  type Surface,
} from './settings';

export interface Ground {
  /** Y of the top face. The block at y-1 carries the material. */
  heights: Uint8Array;
  materials: Uint8Array;
  plants: Uint8Array;
  /** Anchors are resolved before grading, so manual cuts under a deck do not move it. */
  sites?: AnchoredSite[];
}
export const sampleNoise = (seed: number, x: number, z: number) => {
  let n = seed ^ Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const ramp = (lo: number, hi: number, v: number) => ease(Math.max(0, Math.min(1, (v - lo) / (hi - lo))));
function noise(seed: number, x: number, z: number, scale: number) {
  const a = Math.floor(x / scale),
    b = Math.floor(z / scale),
    u = ease(x / scale - a),
    v = ease(z / scale - b);
  return (
    mix(
      mix(sampleNoise(seed, a, b), sampleNoise(seed, a + 1, b), u),
      mix(sampleNoise(seed, a, b + 1), sampleNoise(seed, a + 1, b + 1), u),
      v,
    ) *
      2 -
    1
  );
}
const clamp = (y: number) => Math.max(lowest, Math.min(highest, Math.round(y)));
export const copyGround = (g: Ground): Ground => ({
  heights: g.heights.slice(),
  materials: g.materials.slice(),
  plants: g.plants.slice(),
  sites: g.sites,
});
export function groundAt(g: Ground, x: number, z: number) {
  if (!Number.isInteger(x) || !Number.isInteger(z) || !inside(x, z)) throw Error('Choose whole terrain coordinates within ±' + R + '.');
  const i = indexOfCell(x, z),
    y = g.heights[i];
  return { x, z, y, material: groundKeys[g.materials[i]], water: Math.max(0, seaSurface - y), plants: !!g.plants[i] };
}

/** Compact deterministic height field shared by the game, editor and assistant. */
export function generateGround({ preset, seed, sites }: Pick<Landscape, 'preset' | 'seed' | 'sites'>): Ground {
  const area = side ** 2;
  const heights = new Uint8Array(area),
    materials = new Uint8Array(area),
    plants = new Uint8Array(area);
  if (preset === 'flat') {
    heights.fill(70);
    const g = { heights, materials, plants };
    gradeSites(g, preset, sites);
    return g;
  }
  const phase = sampleNoise(seed, 30, 91) * 6.28;
  for (let z = -R; z <= R; z++)
    for (let x = -R; x <= R; x++) {
      const i = indexOfCell(x, z);
      const large = noise(seed, x + 66, z - 36, 18),
        detail = noise(seed ^ 7, x, z, 7),
        grain = noise(seed ^ 219, x, z, 3);
      const base = large * 4 + detail * 1.7 + grain * 0.45;
      const dist = Math.sqrt(x * x + z * z),
        edge = Math.max(Math.abs(x), Math.abs(z));
      const travel = Math.abs(x - 8.6 - z * 0.32 - 3.4 * Math.sin(z * 0.18 + phase) - 0.55 * detail);
      const path = Math.abs(x + 1.8 + Math.sin(z * 0.16) * 2 + 0.44 * detail);
      const ridge = ramp(16, 42, dist + base * 1.7);
      let h = 70,
        mat: Surface = 'turf';
      switch (preset) {
        case 'valley': {
          const hills = 70 + base * 0.65 + ridge * (14 + base * 1.46 + 6 * detail);
          h = mix(60.35 + grain, hills, ramp(1.6, 12 + ridge * 6, travel));
          h = mix(h, 64.9 + base * 0.6, ramp(0, 4, travel) * (1 - ramp(5, 10, travel)) * 0.34);
          if (h >= 87 + grain * 2) mat = 'snow';
          else if (h > 77 + detail * 3) mat = 'stone';
          else if (h <= 64.5 + detail * 0.7) mat = 'sand';
          else if (path < 1.05 && dist < 20 && z < 2) mat = 'trail';
          else if (detail > 0.17) mat = 'fern';
          break;
        }
        case 'coast': {
          const island = dist + base * 1.45 + 2 * Math.sin(Math.atan2(x, z) * 5 + phase);
          const bay = Math.hypot(x - 12, z + 16) - base * 0.58;
          const coast = Math.max(island - 32, 12 - bay);
          h = 65.4 + base * 0.42 - 1.02 * coast * 0.78;
          if (coast < -4) h = 68.4 + base * 0.55 + (1 - ramp(-24, -4, coast)) * 4.5;
          if (h < 66.1 + grain) mat = 'sand';
          else if (h > 73 + grain) mat = 'clay';
          else if (large > 0.08) mat = 'fern';
          break;
        }
        case 'peaks': {
          const spine = 1 - Math.abs(noise(seed ^ 413, x, z, 18));
          const r = ramp(7, 32, dist + base);
          h = 69 + base * 0.46 + r * (6 + 19 * spine * spine + base * 0.8);
          h = mix(60.3 + detail, h, ramp(6, 15, Math.hypot(x + 6, z + 15) + detail));
          mat = h < 64 ? 'stone' : h >= 79 + detail * 2 ? 'snow' : h > 73 + grain ? 'stone' : large > 0.04 ? 'fern' : 'turf';
          break;
        }
      }
      // The entry clearing is flat across every seed. Authored brushes may replace it.
      h = mix(70, h, ramp(4, 10, dist));
      if (dist < 5) mat = 'turf';
      if (preset === 'valley') {
        const walk = Math.abs(x - Math.max(-5, Math.min(0, (z + 1) * 0.4)));
        if (z <= 0 && z >= -13) {
          h = mix(70, h, ramp(1, 4, walk));
          if (walk < 1.36 + grain * 0.2 && z < -1) mat = 'trail';
        }
      }
      h = mix(h, 53, ramp(42, 48, edge));
      if (edge > 44 && h <= 64) mat = 'sand';
      heights[i] = clamp(h);
      materials[i] = groundKeys.indexOf(mat);
      plants[i] = Number(dist > 4 && mat !== 'trail');
    }
  const g = { heights, materials, plants };
  gradeSites(g, preset, sites);
  return g;
}

function applyRuns(g: Ground, changes: LandRun[]) {
  for (const [x, z, n, y, mat, wild] of changes) {
    const i = indexOfCell(x, z);
    g.heights.fill(y, i, i + n);
    g.materials.fill(groundKeys.indexOf(mat), i, i + n);
    g.plants.fill(wild, i, i + n);
  }
}
export function landscapeGround(settings: Landscape) {
  const g = generateGround(settings);
  if (settings.changes) applyRuns(g, settings.changes);
  return g;
}
/** Persist changed columns, coalescing runs and removing edits that restore the generator. */
export function groundChanges(g: Ground, base: Ground): LandRun[] {
  const changes: LandRun[] = [];
  for (let i = 0; i < g.heights.length; ) {
    const y = g.heights[i],
      m = g.materials[i],
      wild = g.plants[i] as 0 | 1;
    const modified = (j: number) => base.heights[j] !== y || base.materials[j] !== m || base.plants[j] !== wild;
    if (!modified(i)) {
      i++;
      continue;
    }
    const { x, z } = pointOfCell(i);
    let n = 1;
    while (x + n <= R && g.heights[i + n] === y && g.materials[i + n] === m && g.plants[i + n] === wild && modified(i + n)) n++;
    changes.push([x, z, n, y, groundKeys[m], wild]);
    i += n;
  }
  return changes;
}

/** Union of all stamps along a drag. The optional seen set prevents repeat raises
 * on a single stroke. Sorted by row so clients can draw the preview in one pass. */
export function brushCells(b: Brush) {
  const r = b.radius ?? 2,
    x = b.x,
    z = b.z,
    q = b.to ?? b;
  const dx = q.x - x,
    dz = q.z - z,
    s = dx * dx + dz * dz;
  const cells: number[] = [];
  const minX = Math.max(-R, Math.min(x, q.x) - r),
    maxX = Math.min(R, Math.max(x, q.x) + r);
  const minZ = Math.max(-R, Math.min(z, q.z) - r),
    maxZ = Math.min(R, Math.max(z, q.z) + r);
  for (let k = minZ; k <= maxZ; k++)
    for (let j = minX; j <= maxX; j++) {
      const t = s ? Math.max(0, Math.min(1, ((j - x) * dx + (k - z) * dz) / s)) : 0;
      const a = j - x - dx * t,
        c = k - z - dz * t;
      if (b.shape === 'square' ? Math.max(Math.abs(a), Math.abs(c)) < r + 0.5 : a * a + c * c <= (r + 0.5) ** 2)
        cells.push(indexOfCell(j, k));
    }
  return cells;
}

export function paintGround(g: Ground, base: Ground, b: Brush, seen?: Set<number>, previous?: Uint8Array) {
  const original = b.tool === 'smooth' ? (previous ?? g.heights.slice()) : g.heights;
  const level = b.height ?? (b.tool === 'water' ? seaSurface - 3 : g.heights[indexOfCell(b.x, b.z)]);
  const paint = b.material ?? (b.tool === 'water' ? 'sand' : undefined);
  const m = paint ? groundKeys.indexOf(paint) : -1;
  const cells = brushCells(b);
  for (const i of cells) {
    if (seen?.has(i)) continue;
    seen?.add(i);
    switch (b.tool) {
      case 'raise':
      case 'lower':
        g.heights[i] = clamp(original[i] + (b.tool === 'raise' ? 1 : -1) * (b.amount ?? 1));
        break;
      case 'smooth': {
        const { x, z } = pointOfCell(i);
        let total = 0,
          count = 0;
        for (let k = z - 1; k <= z + 1; k++)
          for (let j = x - 1; j <= x + 1; j++)
            if (inside(j, k)) {
              total += original[indexOfCell(j, k)];
              count++;
            }
        g.heights[i] = clamp(total / count);
        break;
      }
      case 'level':
      case 'water':
        g.heights[i] = level;
        g.plants[i] = 0;
        break;
      case 'clear':
        g.plants[i] = 0;
        break;
      case 'restore':
        g.heights[i] = base.heights[i];
        g.materials[i] = base.materials[i];
        g.plants[i] = base.plants[i];
        break;
    }
    if (m !== -1) {
      g.materials[i] = m;
      g.plants[i] = 0;
    }
  }
  return cells;
}
export function checkSpawn(g: Ground, s: Cell) {
  const { x, z, y: terrain } = groundAt(g, s.x, s.z);
  const site = siteAt(g.sites ?? [], s);
  if (site && !onDeck(site, s)) throw Error('Pick a spawn outside ' + site.id + '.');
  const y = site ? Math.max(site.y, terrain) : terrain;
  if (y < seaSurface)
    throw Error('Spawn at ' + x + ', ' + z + ' is underwater. Pick dry land or raise the ground to ' + seaSurface + ' or higher.');
  return { x: x + 0.5, y: y + 0.08, z: z + 0.5 };
}

export function editLandscape(current: Landscape = defaults, edit: LandEdit = {}) {
  const { brushes = [], ...data } = edit;
  if (!Array.isArray(brushes) || brushes.length > 128) throw Error('Use at most 128 terrain brushes per edit.');
  const settings = readLandscape({
    ...current,
    ...data,
    spawn: data.spawn ? { yaw: current.spawn.yaw, ...data.spawn } : current.spawn,
    sites: data.sites === null ? undefined : (data.sites ?? current.sites),
    changes: data.changes === null ? undefined : (data.changes ?? current.changes),
  });
  const base = generateGround(settings);
  const g = copyGround(base);
  if (settings.changes) applyRuns(g, settings.changes);
  for (const brush of brushes) paintGround(g, base, readBrush(brush));
  checkSpawn(g, settings.spawn);
  const changes = groundChanges(g, base);
  if (changes.length) settings.changes = changes;
  else delete settings.changes;
  return settings;
}
