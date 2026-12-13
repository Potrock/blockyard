import { Box3, Color, Triangle, Vector3 } from 'three';
import { finishes, materials, type Finish } from '../../api/materials';
import { hexColor, limits, paintColor, readDesign, roles, type Paint, type XYZ } from './design';
import { availableId } from './session';
import type { AssetPack, PackModel } from '../../api/asset-pack';
import { gridCell, packCells } from './sculpt';
import { sampleSurface } from './surface';
import type { ImportedMesh } from './mesh-source';

export interface CopySettings {
  /** Upper bounds. Dense models may need a smaller grid to stay editable. */
  resolution?: number;
  colors?: number;
  /** Map the sampled palette to the nearest colour in a chosen finish. */
  finish?: Finish;
}

const sampled = new Color();
const lower = (a: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(a + 1e-7)));
const upper = (a: number, n: number) => Math.max(0, Math.min(n - 1, Math.ceil(a - 1e-7) - 1));

/** Project onto the broadest plane first. Each column then has at most
 * three candidate cells, even for a long diagonal across the whole model. */
function raster(mesh: ImportedMesh, res: number, work: { left: number }) {
  const size = mesh.bounds.getSize(new Vector3());
  const scale = res / Math.max(...size.toArray());
  if (!(scale > 0 && Number.isFinite(scale))) throw Error('Choose a model with a visible surface.');
  const span = size.multiplyScalar(scale);
  const dims = span.toArray().map((n) => Math.min(res, Math.max(2, 2 * Math.ceil(n / 2 - 1e-7)))) as XYZ;
  const center = new Vector3(...dims).sub(span).multiplyScalar(0.5);
  const stride = [1, dims[0], dims[0] * dims[1]];
  const voxels = new Uint32Array(stride[2] * dims[2]);
  const depths = new Float32Array(voxels.length).fill(Infinity);
  const tri = new Triangle(),
    box = new Box3(),
    normal = new Vector3(),
    pt = new Vector3(),
    near = new Vector3(),
    weights = new Vector3();
  const lo = [0, 0, 0],
    hi = [0, 0, 0];
  for (const surface of mesh.surfaces) {
    const { positions, indices } = surface;
    const vertex = (p: Vector3, i: number) =>
      p
        .fromArray(positions, 3 * indices[i])
        .sub(mesh.bounds.min)
        .multiplyScalar(scale)
        .add(center);
    for (let f = 0; f < indices.length; f += 3) {
      vertex(tri.a, f);
      vertex(tri.b, f + 1);
      vertex(tri.c, f + 2);
      tri.getNormal(normal);
      if (!normal.lengthSq()) continue;
      const a = Math.abs(normal.x),
        b = Math.abs(normal.y),
        c = Math.abs(normal.z);
      const z = a >= b && a >= c ? 0 : b >= c ? 1 : 2,
        x = (z + 1) % 3,
        y = (z + 2) % 3;
      for (let d = 0; d < 3; d++) {
        const r = tri.a.getComponent(d),
          s = tri.b.getComponent(d),
          t = tri.c.getComponent(d);
        lo[d] = lower(Math.min(r, s, t), dims[d]);
        hi[d] = Math.max(lo[d], upper(Math.max(r, s, t), dims[d]));
      }
      const nz = normal.getComponent(z);
      const mx = normal.getComponent(x) / nz,
        my = normal.getComponent(y) / nz;
      const radius = 0.5 * (Math.abs(mx) + Math.abs(my)),
        intercept = normal.dot(tri.a) / nz;
      work.left -= (hi[x] - lo[x] + 1) * (hi[y] - lo[y] + 1);
      if (work.left < 0) return;
      for (let j = lo[y]; j <= hi[y]; j++)
        for (let i = lo[x]; i <= hi[x]; i++) {
          pt.setComponent(x, i + 0.5).setComponent(y, j + 0.5);
          const h = intercept - (i + 0.5) * mx - (j + 0.5) * my;
          const first = Math.max(lo[z], lower(h - radius, dims[z]));
          const last = Math.min(hi[z], Math.max(first, upper(h + radius, dims[z])));
          for (let k = first; k <= last; k++) {
            const key = i * stride[x] + j * stride[y] + k * stride[z];
            if (depths[key] === 0) continue;
            pt.setComponent(z, k + 0.5);
            box.min.copy(pt).addScalar(-0.5);
            box.max.copy(pt).addScalar(0.5);
            if (!box.intersectsTriangle(tri)) continue;
            tri.closestPointToPoint(pt, near);
            const distance = pt.distanceToSquared(near);
            if (distance >= depths[key] || !tri.getBarycoord(near, weights)) continue;
            const color = sampleSurface(surface, f, weights, sampled) ? 1 + sampled.getHex() : 0;
            if (!color) continue;
            depths[key] = distance;
            voxels[key] = color;
          }
        }
    }
  }
  return { dims, voxels, scale };
}

/** Mark open air, then grow surface colours into enclosed interiors. A
 * solid cuboid collapses to one block and hollow frames retain their holes. */
function fill(voxels: Uint32Array, [w, h, d]: XYZ) {
  const area = w * h;
  const queue = new Uint32Array(voxels.length);
  const air = 0xffffffff;
  let tail = 0;
  function visit(k: number, value: number) {
    if (!voxels[k]) {
      voxels[k] = value;
      queue[tail++] = k;
    }
  }
  function drain() {
    for (let head = 0; head < tail; head++) {
      const k = queue[head],
        v = voxels[k];
      if (k % w) visit(k - 1, v);
      if (k % w !== w - 1) visit(k + 1, v);
      if (k % area >= w) visit(k - w, v);
      if (k % area < area - w) visit(k + w, v);
      if (k >= area) visit(k - area, v);
      if (k + area < voxels.length) visit(k + area, v);
    }
  }
  for (let k = 0; k < voxels.length; k++) {
    if (k < area || k >= area * (d - 1) || k % area < w || k % area >= area - w || k % w === 0 || k % w === w - 1) visit(k, air);
  }
  drain();
  tail = 0;
  for (let k = 0; k < voxels.length; k++) if (voxels[k] !== air && voxels[k]) queue[tail++] = k;
  drain();
  for (let k = 0; k < voxels.length; k++) if (voxels[k] === air) voxels[k] = 0;
}

/** Weighted median cuts only when the source has more tints than requested.
 * Flat artwork keeps its exact colours. Reserve zero for empty cells. */
function palette(voxels: Uint32Array, limit: number) {
  const counts = new Map<number, number>();
  for (const c of voxels) if (c) counts.set(c - 1, (counts.get(c - 1) ?? 0) + 1);
  if (!counts.size) throw Error('No opaque surfaces found. Check opacity and the selected scene.');
  if (counts.size <= limit) return;
  const channel = (c: number, bit: number) => (c >> bit) & 255;
  const group = (list: number[]) => {
    let axis = 0,
      range = 0,
      weight = 0;
    for (const key of list) weight += counts.get(key)!;
    for (const bit of [16, 8, 0]) {
      let lo = 255,
        hi = 0;
      for (const key of list) {
        const n = channel(key, bit);
        lo = Math.min(lo, n);
        hi = Math.max(hi, n);
      }
      if (hi - lo > range) {
        range = hi - lo;
        axis = bit;
      }
    }
    return { list, axis, weight, priority: range * Math.sqrt(weight) };
  };
  const bins = [group(Array.from(counts.keys()))];
  while (bins.length < limit) {
    bins.sort((a, b) => a.priority - b.priority);
    const { list, axis, weight } = bins.pop()!;
    list.sort((a, b) => channel(a, axis) - channel(b, axis));
    // Split at a large change in colour if there is one. A small dark
    // marking should not be swallowed by a nearly uniform background.
    let i = 1,
      score = 0,
      total = 0;
    for (let j = 1; j < list.length; j++) {
      total += counts.get(list[j - 1])!;
      const gap = channel(list[j], axis) - channel(list[j - 1], axis);
      const cut = gap * (0.25 + Math.min(total, weight - total) / weight);
      if (cut > score) {
        i = j;
        score = cut;
      }
    }
    bins.push(group(list.slice(0, i)), group(list.slice(i)));
  }
  const mapped = new Map<number, number>();
  for (const { list, weight } of bins) {
    let rgb = 0;
    for (const bit of [16, 8, 0]) {
      let sum = 0;
      for (const key of list) sum += counts.get(key)! * channel(key, bit);
      rgb |= Math.round(sum / weight) << bit;
    }
    for (const key of list) mapped.set(key + 1, rgb + 1);
  }
  for (let k = 0; k < voxels.length; k++) if (voxels[k]) voxels[k] = mapped.get(voxels[k])!;
}

/** Optional only. Match fixed colours to reusable material roles without
 * unexpectedly making a light source out of a pale surface. */
function roleMap(finish: Finish) {
  const paints = materials(finish);
  const choices = roles.filter((k) => paints[k] !== 'glowstone').map((role) => ({ role, rgb: paintColor(finish, role) }));
  const cache = new Map<number, Paint>();
  return (c: number) => {
    const hit = cache.get(c);
    if (hit) return hit;
    let best = Infinity,
      chosen: Paint = 'base';
    for (const { role, rgb } of choices) {
      const r = (c >> 16) - (rgb >> 16),
        g = ((c >> 8) & 255) - ((rgb >> 8) & 255),
        b = (c & 255) - (rgb & 255);
      const dist = 3 * r * r + 4 * g * g + 2 * b * b;
      if (dist < best) {
        best = dist;
        chosen = role;
      }
    }
    cache.set(c, chosen);
    return chosen;
  };
}

/** Measure occupancy with eight samples per cell. A strict majority avoids
 * inflating thin rings. Preserve open, one-sided surfaces if they would
 * otherwise disappear, including flat signs and coloured billboards. */
function reduceGrid(grid: { dims: XYZ; voxels: Uint32Array; scale: number }) {
  const {
    dims: [w, h, d],
    voxels,
    scale,
  } = grid;
  const out = new Uint32Array(voxels.length / 8);
  const tile = new Uint32Array(8);
  const steps = [0, 1, w, w + 1, w * h, w * h + 1, w * h + w, w * h + w + 1];
  let i = 0;
  for (let z = 0; z < d; z += 2)
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const origin = (z * h + y) * w + x;
        let best = 0,
          count = 0,
          accent = 0,
          darkest = Infinity,
          n = 0,
          red = 0,
          green = 0,
          blue = 0;
        for (const step of steps) {
          const c = voxels[origin + step];
          if (!c) continue;
          const rgb = c - 1;
          red += rgb >> 16;
          green += (rgb >> 8) & 255;
          blue += rgb & 255;
          let same = 1;
          for (let j = 0; j < n; j++) if (tile[j] === c) same++;
          tile[n++] = c;
          // Keep fine ink lines. Two samples must agree, and the line
          // must be substantially darker than the rest of the cell.
          if (same === 2) {
            const light = 2 * (rgb >> 16) + 3 * ((rgb >> 8) & 255) + (rgb & 255);
            if (light < darkest) {
              darkest = light;
              accent = c;
            }
          }
          if (same > count) {
            count = same;
            best = c;
          }
        }
        if (accent && darkest < 6 * 42 && darkest + 6 * 43 < (2 * red + 3 * green + blue) / n) best = accent;
        if (count === 1 && n > 1) best = 1 + ((Math.round(red / n) << 16) | (Math.round(green / n) << 8) | Math.round(blue / n));
        if (n >= 5 || (n && (w === 2 || h === 2 || d === 2))) out[i] = best;
        i++;
      }
  if (!out.some(Boolean)) {
    for (let z = 0; z < d; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const c = voxels[(z * h + y) * w + x];
          if (c) out[((z >> 1) * (h / 2) + (y >> 1)) * (w / 2) + (x >> 1)] = c;
        }
  }
  return { voxels: out, dims: [w / 2, h / 2, d / 2] as XYZ, scale: scale / 2 };
}

function blocks(voxels: Uint32Array, [w, h, d]: XYZ, convert: (rgb: number) => Paint) {
  const masks = new Map<Paint, Set<number>>(),
    all = new Set<number>();
  for (let i = 0; i < voxels.length; i++) {
    if (!voxels[i]) continue;
    const color = convert(voxels[i] - 1);
    let cells = masks.get(color);
    if (!cells) masks.set(color, (cells = new Set()));
    const key = gridCell((i % w) - Math.floor(w / 2), Math.floor(i / w) % h, Math.floor(i / (w * h)) - Math.floor(d / 2));
    cells.add(key);
    all.add(key);
  }
  // Sometimes a solid undercoat plus paint is much cheaper than cutting
  // that shape into separate boxes around each marking. Keep the exact cells.
  const groups = [...masks]
    .map(([color, mask]) => ({ color, boxes: packCells(mask, color) }))
    .sort((a, b) => b.boxes.length - a.boxes.length);
  const largest = groups[0];
  const others = groups.slice(1).flatMap((g) => g.boxes);
  if (!largest || others.length >= limits.boxes) return;
  if (groups.length > 1) {
    const full = packCells(all, largest.color);
    if (full.length < largest.boxes.length) largest.boxes = full;
  }
  if (largest.boxes.length + others.length > limits.boxes) return;
  return { boxes: [...largest.boxes, ...others], colors: groups.length };
}

// When the choice is between dropping resolution and combining nearly
// identical shades, try the latter and tell the creator if it was used.
function consolidate(voxels: Uint32Array) {
  const counts = new Map<number, number>();
  for (const c of voxels) if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  const joined = new Map<number, number>();
  const kept: number[] = [];
  for (const c of [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)) {
    const match = kept.find((b) => {
      const x = c - 1,
        y = b - 1;
      return ((x >> 16) - (y >> 16)) ** 2 + (((x >> 8) & 255) - ((y >> 8) & 255)) ** 2 + ((x & 255) - (y & 255)) ** 2 <= 24 ** 2;
    });
    if (match) joined.set(c, match);
    else kept.push(c);
  }
  if (!joined.size) return false;
  for (let i = 0; i < voxels.length; i++) voxels[i] = joined.get(voxels[i]) ?? voxels[i];
  return true;
}

export function copyIdentity(pack: AssetPack, file: PackModel) {
  return {
    id: availableId(
      file.id.slice(0, 25) + '-vox',
      [...pack.assets, ...(pack.models ?? [])].map((a) => a.id),
    ),
    name: file.name.slice(0, 41).trimEnd() + ' voxels',
  };
}

export function voxelCopy(mesh: ImportedMesh, file: { id: string; name: string }, settings: CopySettings = {}) {
  const { resolution = 24, colors = 16, finish } = settings;
  if (finish !== undefined && !Object.hasOwn(finishes, finish)) throw Error('Choose a known material finish or use the original colours.');
  const convert = finish ? roleMap(finish) : hexColor;
  if (!Number.isInteger(resolution) || resolution < 6 || resolution > 32) throw Error('Choose 6–32 cells along the longest side.');
  if (!Number.isInteger(colors) || colors < 1 || colors > 32) throw Error('Choose 1–32 colours for the copy.');
  const work = { left: 1800000 };
  function candidate(n: number) {
    const grid = raster(mesh, n * 2, work);
    if (!grid) return;
    fill(grid.voxels, grid.dims);
    const { dims, voxels, scale } = reduceGrid(grid);
    palette(voxels, colors);
    const exact = blocks(voxels, dims, convert);
    const packed = exact ?? (consolidate(voxels) ? blocks(voxels, dims, convert) : undefined);
    if (packed) {
      const warnings = mesh.warnings.slice();
      if (!exact) warnings.push('Grouped similar shades to keep more shape detail.');
      if (n !== resolution) warnings.push('Used ' + n + ' cells on the longest side to fit within ' + limits.boxes + ' boxes.');
      const unit = Math.max(4, Math.min(64, 2 ** Math.round(Math.log2(scale))));
      const design = readDesign({
        id: file.id,
        name: file.name,
        unit,
        finish,
        parts: [{ id: 'body', pivot: [0, 0, 0], boxes: packed.boxes }],
      });
      return {
        design,
        warnings,
        dimensions: dims,
        colors: packed.colors,
        resolution: n,
        boxes: packed.boxes.length,
        sourceTriangles: mesh.triangles,
      };
    }
  }
  // Always honour an exact fit. On overflow, search a smaller bracket
  // instead of rasterising every integer size from 32 to 6. Box count is
  // approximate (especially for thin features), so keep the best actual fit.
  let best = candidate(resolution);
  if (best) return best;
  let lo = 6,
    hi = resolution - 1;
  while (lo <= hi && work.left >= 0) {
    const n = (lo + hi) >> 1;
    const next = candidate(n);
    if (next) {
      best = next;
      lo = n + 1;
    } else hi = n - 1;
  }
  if (best) return best;
  if (work.left < 0) throw Error('The mesh is too dense to copy. Simplify the mesh or choose a smaller resolution.');
  throw Error('Reduce the colour count or simplify the mesh.');
}
