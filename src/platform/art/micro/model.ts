type Box = [number, number, number, number, number, number, number];

/** Transferable integer bounds and packed colour per box, in paint order. */
export interface MicroSnapshot {
  resolution: number;
  boxes: Int32Array;
}

/**
 * A static microvoxel sculpture. Coordinates are metres. A box is centred on (x, z)
 * and rises from y. Later boxes paint over earlier ones. Only the exposed skin is
 * uploaded, in a single mesh with its own palette, independent of game block IDs.
 */
export class MicroModel {
  private readonly boxes: Box[] = [];
  private readonly palette = new Map<number, number>();

  constructor(readonly resolution = 32) {
    if (!Number.isInteger(resolution) || resolution < 1) throw new RangeError('Invalid microvoxel resolution');
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, rgb: number, glow = 0) {
    const s = this.resolution;
    const x0 = Math.round((x - w / 2) * s),
      x1 = Math.round((x + w / 2) * s);
    const y0 = Math.round(y * s),
      y1 = Math.round((y + h) * s);
    const z0 = Math.round((z - d / 2) * s),
      z1 = Math.round((z + d / 2) * s);
    if (!Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) throw new RangeError('Invalid microvoxel box');
    if (x0 >= x1 || y0 >= y1 || z0 >= z1) return;
    if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff || !(glow >= 0 && glow <= 1))
      throw new RangeError('Expected an RGB colour and glow between 0 and 1');
    const paint = rgb | (Math.round(glow * 255) << 24);
    let id = this.palette.get(paint);
    if (!id) {
      id = this.palette.size + 1;
      if (id > 4096) throw new RangeError('Too many microvoxel colours');
      this.palette.set(paint, id);
    }
    this.boxes.push([x0, y0, z0, x1, y1, z1, id]);
  }

  /** Stair-stepped ropes, branches and spars. */
  line(x: number, y: number, z: number, endX: number, endY: number, endZ: number, size: number, rgb: number) {
    if (!(size >= 1 / this.resolution)) throw new RangeError('Line must be at least one microvoxel wide');
    const dx = endX - x,
      dy = endY - y,
      dz = endZ - z;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / size));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.box(x + dx * t, y + dy * t, z + dz * t, size, size, size, rgb);
    }
  }

  /** A copy, safe to transfer. Use client.scene.sculpt(model) for background meshing. */
  snapshot(): MicroSnapshot {
    if (this.boxes.length > 65536) throw RangeError('Split this sculpture into smaller models');
    const boxes = new Int32Array(this.boxes.length * 7);
    const palette = [...this.palette.keys()];
    let n = 0;
    for (const box of this.boxes) {
      for (let j = 0; j < 6; j++) {
        const value = box[j];
        if ((value | 0) !== value) throw RangeError('Sculpture coordinates exceed 32-bit precision');
        boxes[n++] = value;
      }
      boxes[n++] = palette[box[6] - 1];
    }
    return { resolution: this.resolution, boxes };
  }

  /** Rebuild a snapshot without converting integer coordinates through metres. */
  static restore({ resolution, boxes }: MicroSnapshot) {
    const model = new MicroModel(resolution);
    if (!(boxes instanceof Int32Array) || boxes.length % 7 || boxes.length > 65536 * 7) throw Error('Invalid sculpture data');
    for (let i = 0; i < boxes.length; i += 7) {
      const value = boxes[i + 6];
      let id = model.palette.get(value);
      if (!id) {
        id = model.palette.size + 1;
        if (id > 4096) throw RangeError('Too many microvoxel colours');
        model.palette.set(value, id);
      }
      const [x,y,z,u,v,w] = boxes.subarray(i, i + 6);
      if (x >= u || y >= v || z >= w) throw Error('Invalid sculpture bounds');
      model.boxes.push([x,y,z,u,v,w,id]);
    }
    return model;
  }

  /** Data for client.scene.mesh(). Compile once per design and reuse at different poses. */
  mesh(maxTriangles = Infinity) {
    if (!this.boxes.length) throw new Error('Empty microvoxel model');

    // A nine-metre timber can be just one cell. Split space only where a box starts or
    // ends. The empty border lets the face sweep and the corner samples read neighbours.
    const planes = [0, 1, 2].map((axis) => {
      const cuts = new Set<number>();
      for (const box of this.boxes) {
        cuts.add(box[axis]);
        cuts.add(box[axis + 3]);
      }
      return [...cuts].sort((a, b) => a - b);
    });
    const [xs, ys, zs] = planes.map((cuts) => new Map(cuts.map((p, i) => [p, i + 1])));
    const sizes = planes.map((cuts) => cuts.length - 1);
    const [nx, ny, nz] = sizes.map((size) => size + 2);
    if (nx * ny * nz > 8_000_000) throw new RangeError('Split this microvoxel model into smaller parts');
    const cells = new Uint16Array(nx * ny * nz);
    const stride = [1, nx, nx * ny];
    for (const [x, y, z, x1, y1, z1, paint] of this.boxes) {
      const lo = xs.get(x)!,
        hi = xs.get(x1)!,
        top = ys.get(y1)!,
        back = zs.get(z1)!;
      for (let k = zs.get(z)!; k < back; k++)
        for (let j = ys.get(y)!; j < top; j++) {
          const start = k * stride[2] + j * nx;
          cells.fill(paint, start + lo, start + hi);
        }
    }

    const positions: number[] = [],
      normals: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    const height = this.palette.size;
    const point = [0, 0, 0],
      normal = [0, 0, 0];
    const s = this.resolution;
    for (let axis = 0; axis < 3; axis++) {
      // u cross v points along the positive axis. A sign on the colour encodes winding.
      const u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      const w = sizes[u],
        h = sizes[v],
        du = stride[u],
        dv = stride[v],
        step = stride[axis];
      const mask = new Int16Array(w * h);
      for (let k = 0; k <= sizes[axis]; k++) {
        const base = k * step + du + dv;
        for (let j = 0; j < h; j++)
          for (let i = 0, p = base + j * dv; i < w; i++, p += du) {
            const a = cells[p],
              b = cells[p + step];
            mask[j * w + i] = a && b ? 0 : a - b;
          }

        // Merge adjacent coplanar faces with the same paint before emitting any vertices.
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w;) {
            const id = mask[j * w + i];
            if (id === 0) {
              i++;
              continue;
            }
            let right = i + 1,
              end = j + 1;
            while (right < w && mask[j * w + right] === id) right++;
            rows: while (end < h) {
              for (let a = i; a < right; a++) if (mask[end * w + a] !== id) break rows;
              end++;
            }
            for (let row = j; row < end; row++) mask.fill(0, row * w + i, row * w + right);

            if (indices.length / 3 + 2 > maxTriangles) throw new RangeError('Too many triangles. Simplify the sculpture.');
            const n = positions.length / 3;
            const outside = base + (id > 0 ? step : 0);
            normal[axis] = Math.sign(id);
            point[axis] = planes[axis][k] / s;
            for (let corner = 0; corner < 4; corner++) {
              const highU = corner === 1 || corner === 2,
                highV = corner >= 2;
              point[u] = planes[u][highU ? right : i] / s;
              point[v] = planes[v][highV ? end : j] / s;
              positions.push(point[0], point[1], point[2]);
              normals.push(normal[0], normal[1], normal[2]);
              // Soft contact shading at inside corners. Each palette row is a two-pixel
              // ramp, so the shader interpolates between dark and light without new attributes.
              const p = outside + (highU ? right - 1 : i) * du + (highV ? end - 1 : j) * dv;
              const a = highU ? du : -du,
                b = highV ? dv : -dv;
              const edges = Number(!!cells[p + a]) + Number(!!cells[p + b]);
              const dark = edges === 2 ? 3 : edges + Number(!!cells[p + a + b]);
              uvs.push(0.75 - dark / 6, (Math.abs(id) - 0.5) / height);
            }
            if (id > 0) indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
            else indices.push(n, n + 2, n + 1, n, n + 3, n + 2);
            i = right;
          }
      }
      normal[axis] = 0;
    }

    const pixels = new Uint8Array(height * 8);
    const light = new Uint8Array(height * 2);
    for (const [paint, id] of this.palette) {
      const r = (paint >> 16) & 255,
        g = (paint >> 8) & 255,
        b = paint & 255;
      pixels.set([r * 0.72, g * 0.75, b * 0.8, 255, r, g, b, 255], (id - 1) * 8);
      light.fill(paint >>> 24, (id - 1) * 2, id * 2);
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: positions.length / 3 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices),
      width: 2,
      height,
      pixels,
      smooth: true,
      emissive: light.some(Boolean) ? light : undefined,
    };
  }
}
