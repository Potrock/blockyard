import { limits, readDesign, roles, type Block, type Design, type Paint, type Part, type XYZ } from './design';

export const sculptTools = ['add', 'paint', 'erase'] as const;
export const sculptShapes = ['line', 'box', 'ellipsoid'] as const;
export const mirrorAxes = ['x', 'y', 'z'] as const;
export const brushSizes = [1, 3, 5, 7] as const;
export const strokeLimit = 8192;
export const editLimit = 32768;
export type Brush = {
  tool: (typeof sculptTools)[number];
  paint?: Paint;
  shape?: (typeof sculptShapes)[number];
  size?: (typeof brushSizes)[number];
  mirror?: { axis: (typeof mirrorAxes)[number]; plane: number };
};
export type Stroke = Brush & { part: string; from: XYZ; to?: XYZ };
type CellSet = Set<number>;

// Coordinates range from -128 to +127. Keep only the cells under the
// brush, even for a sparse model stretching across the entire grid.
const A = limits.axis;
const cell = (x: number, y: number, z: number) => x + A + ((y + A) << 8) + ((z + A) << 16);
export { cell as gridCell };
export const coordinates = (k: number): XYZ => [(k & 255) - A, ((k >> 8) & 255) - A, (k >> 16) - A];

function checkPoint(p: XYZ) {
  if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => Number.isInteger(v) && v >= -A && v < A))
    throw Error('Choose a whole cell between −128 and 127 on each axis.');
}

/** Sample a line or an inclusive pair of corners. Reusing the set joins the
 * segments of one continuous pen stroke without double painting its joints. */
export function footprint(brush: Brush, from: XYZ, to = from, cells: CellSet = new Set()): CellSet {
  checkPoint(from);
  checkPoint(to);
  const { shape = 'line', size = 1, mirror } = brush;
  if (!sculptShapes.includes(shape)) throw Error('Choose line, box or ellipsoid.');
  if (!brushSizes.includes(size) || (shape !== 'line' && size !== 1))
    throw Error('Use size 1, 3, 5 or 7 for a line. Corners set the size of a box or ellipsoid.');
  const axis = mirror ? mirrorAxes.indexOf(mirror.axis) : -1;
  if (mirror && (axis < 0 || !Number.isInteger(mirror.plane * 2) || Math.abs(mirror.plane) > A))
    throw Error('Mirror on X, Y or Z at a whole or half cell boundary.');
  function put(x: number, y: number, z: number) {
    if (Math.min(x, y, z) < -A || Math.max(x, y, z) >= A)
      throw Error('The brush reaches outside the model grid. Move it inward or adjust the mirror plane.');
    cells.add(cell(x, y, z));
    if (cells.size > strokeLimit) throw Error('Use up to ' + strokeLimit + ' cells in one stroke, including its mirror.');
  }
  function stamp(x: number, y: number, z: number) {
    put(x, y, z);
    if (!mirror) return;
    // Reflect cell centres, so mirroring around zero maps 0 to -1.
    const k = 2 * mirror.plane - 1;
    put(axis === 0 ? k - x : x, axis === 1 ? k - y : y, axis === 2 ? k - z : z);
  }
  if (shape === 'line') {
    const [x, y, z] = from,
      dx = to[0] - x,
      dy = to[1] - y,
      dz = to[2] - z;
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy), Math.abs(dz)),
      r = (size - 1) / 2;
    for (let i = 0; i <= steps; i++) {
      const a = Math.round(x + (dx * i) / steps),
        b = Math.round(y + (dy * i) / steps),
        c = Math.round(z + (dz * i) / steps);
      for (let u = -r; u <= r; u++)
        for (let v = -r; v <= r; v++)
          for (let w = -r; w <= r; w++) {
            if (u * u + v * v + w * w <= r * (r + 1)) stamp(a + u, b + v, c + w);
          }
    }
  } else {
    const [x, y, z] = from.map((v, i) => Math.min(v, to[i]));
    const [w, h, d] = from.map((v, i) => 1 + Math.abs(v - to[i]));
    if (w * h * d > strokeLimit * 4) throw Error('Use a smaller brush volume.');
    for (let u = 0; u < w; u++)
      for (let v = 0; v < h; v++)
        for (let t = 0; t < d; t++) {
          if (shape === 'box' || ((2 * u + 1 - w) / w) ** 2 + ((2 * v + 1 - h) / h) ** 2 + ((2 * t + 1 - d) / d) ** 2 <= 1)
            stamp(x + u, y + v, z + t);
        }
  }
  return cells;
}

export function owner(boxes: Block[], [x, y, z]: XYZ): number {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (x >= b[0] && y >= b[1] && z >= b[2] && x < b[0] + b[3] && y < b[1] + b[4] && z < b[2] + b[5]) return i;
  }
  return -1;
}

/** Grow lexicographically ordered spans into rows, then slabs. The packed
 * result depends on occupied cells, never pointer speed or traversal order. */
export function packCells(mask: ReadonlySet<number>, paint: Paint) {
  const remaining = new Set(mask);
  const result: Block[] = [];
  for (const k of Array.from(mask).sort((a, b) => a - b)) {
    if (!remaining.has(k)) continue;
    const [x, y, z] = coordinates(k);
    let w = 1,
      h = 1,
      d = 1;
    while (x + w < A && remaining.has(k + w)) w++;
    rows: while (y + h < A) {
      for (let i = 0; i < w; i++) if (!remaining.has(k + (h << 8) + i)) break rows;
      h++;
    }
    slabs: while (z + d < A) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!remaining.has(k + (d << 16) + (j << 8) + i)) break slabs;
      d++;
    }
    for (let a = 0; a < d; a++) for (let b = 0; b < h; b++) for (let i = 0; i < w; i++) remaining.delete(k + (a << 16) + (b << 8) + i);
    result.push([x, y, z, w, h, d, paint]);
  }
  return result;
}

const dimensions = [0, 1, 2] as const;
const extents = [3, 4, 5] as const;

/** Subtract a rectangular brush, keeping at most six non-overlapping pieces.
 * Cut every paint layer so a hidden colour never reappears inside a hole. */
function subtract(box: Block, cut: Block, result: Block[]) {
  for (const a of dimensions)
    if (box[a] >= cut[a] + cut[extents[a]] || cut[a] >= box[a] + box[extents[a]]) {
      result.push(box);
      return;
    }
  const core: Block = [...box];
  for (const a of dimensions) {
    const end = core[a] + core[extents[a]];
    if (core[a] < cut[a]) {
      const slice: Block = [...core];
      slice[extents[a]] = cut[a] - core[a];
      result.push(slice);
      core[a] = cut[a];
      core[extents[a]] = end - core[a];
    }
    const right = cut[a] + cut[extents[a]];
    if (right < end) {
      const slice: Block = [...core];
      slice[a] = right;
      slice[extents[a]] = end - right;
      result.push(slice);
      core[extents[a]] = right - core[a];
    }
  }
}

/** Adjacent strokes of the same paint can share a box. Restrict this to
 * consecutive additions to keep existing layer order and handles intact. */
function append(boxes: Block[], next: Block) {
  let current = next;
  while (boxes.length) {
    const prev = boxes[boxes.length - 1];
    if (prev[6] !== current[6]) break;
    const axis = dimensions.find((a) => prev[a] !== current[a]);
    if (axis === undefined || dimensions.some((a) => a !== axis && (prev[a] !== current[a] || prev[extents[a]] !== current[extents[a]])))
      break;
    if (prev[axis] + prev[extents[axis]] !== current[axis] && current[axis] + current[extents[axis]] !== prev[axis]) break;
    boxes.pop();
    current = [...current];
    current[axis] = Math.min(prev[axis], current[axis]);
    current[extents[axis]] += prev[extents[axis]];
  }
  boxes.push(current);
}

export function applyBrush(part: Part, brush: Brush, cells: ReadonlySet<number>) {
  const { tool, paint } = brush;
  if (!sculptTools.includes(tool)) throw Error('Choose add, paint or erase.');
  if (tool !== 'erase' && (!paint || (!roles.some((v) => v === paint) && !/^#[0-9a-f]{6}$/i.test(paint))))
    throw Error('Choose a paint role or #rrggbb colour.');
  if (tool === 'erase' && paint !== undefined) throw Error('Erase does not use paint.');
  const changed = new Set<number>();
  for (const k of cells) {
    const i = owner(part.boxes, coordinates(k));
    if (tool === 'add' ? i < 0 : i >= 0 && (tool === 'erase' || part.boxes[i][6] !== paint)) changed.add(k);
  }
  if (!changed.size) return 0;
  const strokes = packCells(changed, paint ?? 'dark');
  const complex = 'Too many boxes for this stroke. Use shorter strokes or more regular shapes.';
  if (strokes.length > limits.boxes * 2) throw Error(complex);
  if (tool === 'erase') {
    let boxes = part.boxes;
    for (const cut of strokes) {
      const rest: Block[] = [];
      for (const box of boxes) subtract(box, cut, rest);
      if (rest.length > limits.boxes * 4) throw Error(complex);
      boxes = rest;
    }
    if (!boxes.length) throw Error('Keep at least one cell in ' + part.id + '. Use Delete part to remove it entirely.');
    if (boxes.length > limits.boxes) throw Error(complex);
    part.boxes = boxes;
  } else {
    const boxes = part.boxes.slice();
    for (const box of strokes) append(boxes, box);
    if (boxes.length > limits.boxes) throw Error(complex);
    part.boxes = boxes;
  }
  return changed.size;
}

/** Pure MCP / editor operation. Never modify the input when a later stroke
 * fails, and run the ordinary authoring checks on the result. */
export function sculptModel(input: unknown, edits: Stroke[]) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 64) throw Error('Use 1 to 64 sculpting strokes.');
  const design: Design = readDesign(input);
  let total = 0,
    changed = 0;
  for (const [i, op] of edits.entries()) {
    try {
      const part = design.parts.find((p) => p.id === op.part);
      if (!part) throw Error('Unknown part. Choose ' + design.parts.map((p) => p.id).join(', ') + '.');
      const cells = footprint(op, op.from, op.to);
      if ((total += cells.size) > editLimit) throw Error('Sculpt at most ' + editLimit + ' cells in one preview.');
      changed += applyBrush(part, op, cells);
    } catch (e) {
      throw Error('Stroke ' + (i + 1) + ': ' + (e instanceof Error ? e.message : 'Invalid stroke.'));
    }
  }
  return { design: readDesign(design), changed };
}
