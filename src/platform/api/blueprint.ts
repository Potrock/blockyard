import type { BlockRef, BlueprintLike, Vec3 } from './types';

/** Only the build artifact reader registers these. Editing or materializing
 * a grid drops the shortcut. The public BlueprintLike contract stays intact. */
export const bakedStructures = new WeakMap<BlueprintLike, { origin: Vec3; size: Vec3; palette: BlockRef[]; runs: Uint8Array }>();

/** A `Blueprint` as plain data. */
export interface BlueprintData {
  origin: Vec3;
  size: Vec3;
  /** Palette index per cell (x fastest, then z, then y); -1 leaves the terrain. */
  cells: Int16Array;
  palette: BlockRef[];
}

/**
 * A voxel structure stamped into the world as it generates (in the Rust workers), so it is
 * there from the first frame, costs nothing at runtime, and survives chunk reloads.
 *
 * Coordinates are world coordinates inside the box `origin .. origin + size`. Cells you never
 * write keep the natural terrain; write `'air'` to carve.
 */
export class Blueprint {
  readonly origin: Vec3;
  readonly size: Vec3;
  // Keep shipped maps in their compact form between visits. The editor and
  // ordinary blueprints still have random access to signed palette indices.
  private grid?: Int16Array;
  private runs?: Uint8Array;
  private palette: BlockRef[] = [];
  private paletteIndex = new Map<BlockRef, number>();

  constructor(origin: Vec3, size: Vec3) {
    this.origin = { x: Math.floor(origin.x), y: Math.floor(origin.y), z: Math.floor(origin.z) };
    this.size = { x: Math.floor(size.x), y: Math.floor(size.y), z: Math.floor(size.z) };
  }

  private get cells(): Int16Array {
    if (!this.grid) {
      const grid = new Int16Array(this.size.x * this.size.y * this.size.z);
      if (this.runs) this.expand(grid);
      else grid.fill(-1);
      this.grid = grid;
      this.runs = undefined;
      bakedStructures.delete(this);
    }
    return this.grid;
  }

  /** @internal Build artifact from a trusted local map factory. */
  static fromRuns(origin: Vec3, size: Vec3, palette: BlockRef[], runs: Uint8Array): Blueprint {
    const b = new Blueprint(origin, size);
    b.runs = runs;
    for (const block of palette) b.ref(block);
    return b;
  }

  /** Expand straight into the room's byte palette, or restore signed indices
   * for editing. Byte 255 preserves underlying terrain in either format. */
  private expand(out: Int16Array | Uint8Array, ids?: number[]) {
    const runs = this.runs!;
    let start = 0;
    for (let i = 0; i < runs.length;) {
      const index = runs[i++];
      if (index !== 255 && index >= this.palette.length) throw new Error('Invalid baked palette index');
      let end = start + 1;
      for (let shift = 0; ; shift += 7) {
        const byte = runs[i++];
        if (byte === undefined || shift > 28) throw new Error('Invalid baked map run');
        end += (byte & 127) << shift;
        if (byte < 128) break;
      }
      if (end <= start || end > out.length) throw new Error('Baked map run outside its tile');
      const value = index === 255 ? -1 : ids ? ids[index] : index;
      if (end - start <= 8) {
        while (start < end) out[start++] = value;
      } else {
        out.fill(value, start, end);
        start = end;
      }
    }
    if (start !== out.length) throw new Error('Incomplete baked map');
  }

  /** As plain data, to send it to a client or a worker (`Blueprint.fromData` on the other side). */
  toData(): BlueprintData {
    return { origin: this.origin, size: this.size, cells: this.cells.slice(), palette: [...this.palette] };
  }

  static fromData(d: BlueprintData): Blueprint {
    const b = new Blueprint(d.origin, d.size);
    b.cells.set(d.cells);
    for (const block of d.palette) b.ref(block);
    return b;
  }

  /** Box centred on (cx, cz) horizontally, spanning y0..y1 inclusive. */
  static centered(cx: number, cz: number, radius: number, y0: number, y1: number): Blueprint {
    return new Blueprint({ x: cx - radius, y: y0, z: cz - radius }, { x: radius * 2 + 1, y: y1 - y0 + 1, z: radius * 2 + 1 });
  }

  private index(x: number, y: number, z: number): number {
    const lx = x - this.origin.x;
    const ly = y - this.origin.y;
    const lz = z - this.origin.z;
    if (lx < 0 || ly < 0 || lz < 0 || lx >= this.size.x || ly >= this.size.y || lz >= this.size.z) return -1;
    return (ly * this.size.z + lz) * this.size.x + lx;
  }

  private ref(block: BlockRef): number {
    let i = this.paletteIndex.get(block);
    if (i === undefined) {
      i = this.palette.length;
      this.palette.push(block);
      this.paletteIndex.set(block, i);
    }
    return i;
  }

  set(x: number, y: number, z: number, block: BlockRef): this {
    const i = this.index(Math.floor(x), Math.floor(y), Math.floor(z));
    if (i >= 0) this.cells[i] = this.ref(block);
    return this;
  }

  get(x: number, y: number, z: number): BlockRef | undefined {
    const i = this.index(Math.floor(x), Math.floor(y), Math.floor(z));
    if (i < 0 || this.cells[i] < 0) return undefined;
    return this.palette[this.cells[i]];
  }

  /** Fill an inclusive box. `block` may be a function for patterns. */
  fill(a: Vec3, b: Vec3, block: BlockRef | ((x: number, y: number, z: number) => BlockRef | undefined)): this {
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    const [z0, z1] = [Math.min(a.z, b.z), Math.max(a.z, b.z)];
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const v = typeof block === 'function' ? block(x, y, z) : block;
          if (v !== undefined) this.set(x, y, z, v);
        }
    return this;
  }

  /**
   * Visit every column within `radius` of (cx, cz); the callback gets the horizontal distance
   * and angle so rings, walls and seats are one-liners.
   */
  columns(cx: number, cz: number, radius: number, fn: (x: number, z: number, dist: number, angle: number) => void): this {
    const r = Math.ceil(radius);
    for (let z = cz - r; z <= cz + r; z++)
      for (let x = cx - r; x <= cx + r; x++) {
        const d = Math.hypot(x + 0.5 - (cx + 0.5), z + 0.5 - (cz + 0.5));
        if (d <= radius) fn(x, z, d, Math.atan2(z - cz, x - cx));
      }
    return this;
  }

  /** A copy shifted by `offset` (place one build in several spots). */
  moved(offset: Vec3): Blueprint {
    const bp = new Blueprint(
      { x: this.origin.x + Math.floor(offset.x), y: this.origin.y + Math.floor(offset.y), z: this.origin.z + Math.floor(offset.z) },
      this.size,
    );
    if (this.runs) bp.runs = this.runs;
    else if (this.grid) bp.grid = this.grid.slice();
    bp.palette = [...this.palette];
    bp.paletteIndex = new Map(this.paletteIndex);
    return bp;
  }

  /** Visit every written cell (block names as written). */
  forEach(fn: (x: number, y: number, z: number, block: BlockRef) => void) {
    const { x: sx, y: sy, z: sz } = this.size;
    const cells = this.cells;
    for (let y = 0; y < sy; y++)
      for (let z = 0; z < sz; z++)
        for (let x = 0; x < sx; x++) {
          const c = cells[(y * sz + z) * sx + x];
          if (c >= 0) fn(x + this.origin.x, y + this.origin.y, z + this.origin.z, this.palette[c]);
        }
  }

  /** Resolve block names and pack for the generator. */
  build(resolve: (block: BlockRef) => number) {
    const ids = this.palette.map((b) => resolve(b));
    const data = new Uint8Array(this.size.x * this.size.y * this.size.z);
    if (this.runs) this.expand(data, ids);
    else {
      const cells = this.cells;
      for (let i = 0; i < data.length; i++) data[i] = cells[i] < 0 ? 255 : ids[cells[i]];
    }
    return { origin: this.origin, size: this.size, data };
  }
}
