import { fitsProp, PROP_GRID } from '../character/prop';
import type { CosmeticModel } from './types';

type Paint = string | { color: string; glow?: boolean };

/** A small, painted model for hats, backpacks and held items. Use integer
 * coordinates. Four cells make one texel and a head is 32 cells across.
 * +Y is up and +Z faces the viewer. The origin sits at the centre of the
 * top of the head or between the shoulder blades. */
export class PixelModel {
  private boxes: CosmeticModel['boxes'] = [];

  /** The lower corner and size, then the colour and optional bevel in cells. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, paint: Paint, round = 0) {
    const { color, glow } = typeof paint === 'string' ? { color: paint, glow: false } : paint;
    if (!color || ![x, y, z, w, h, d].every(Number.isInteger) || Math.min(w, h, d) <= 0 || !Number.isFinite(round) || round < 0)
      throw Error('Use an integer corner, positive whole cell counts, a colour and a non-negative bevel.');
    if (this.boxes.length >= 256) throw Error('Use at most 256 boxes per painted model.');
    const g = PROP_GRID;
    this.boxes.push({
      from: [x / g, y / g, z / g],
      to: [(x + w) / g, (y + h) / g, (z + d) / g],
      color,
      round: round / g,
      ...(glow ? { glow: true } : {}),
    });
    return this;
  }

  /** Mirror one box across X = 0, for paired straps or trim. */
  pair(x: number, y: number, z: number, w: number, h: number, d: number, paint: Paint, round = 0) {
    return this.box(x, y, z, w, h, d, paint, round).box(-x - w, y, z, w, h, d, paint, round);
  }

  /** A flat circular badge, centred at (x, y) and extruded in +Z. Equal
   * rows are a single box so the edge stays crisp and the faces stay flat. */
  disc(x: number, y: number, z: number, radius: number, depth: number, paint: Paint) {
    if (!Number.isInteger(radius) || radius < 1 || radius > 127) throw Error('Use a disc radius of 1–127 cells.');
    let start = -radius,
      width = 0;
    for (let j = -radius; j <= radius; j++) {
      const half = j === radius ? 0 : Math.round(Math.sqrt(radius ** 2 - (j + 0.5) ** 2));
      if (half === width) continue;
      if (width) this.box(x - width, y + start, z, 2 * width, j - start, depth, paint);
      start = j;
      width = half;
    }
    return this;
  }

  /** Extrude a pixel drawing in +Z from its lower left corner. Write rows
   * from the top down. A dot or space leaves the existing colour alone. */
  stamp(x: number, y: number, z: number, rows: readonly string[], palette: Readonly<Record<string, Paint>>, depth = 1, scale = 1) {
    if (!Number.isInteger(scale) || scale < 1 || !rows.length || rows.length > 128)
      throw Error('Use 1–128 rows and a positive integer scale.');
    for (const [j, row] of rows.entries()) {
      if (row.length > 128) throw Error('A stamp row can be up to 128 cells wide.');
      for (let i = 0; i < row.length; ) {
        const code = row[i];
        let end = i + 1;
        while (row[end] === code) end++;
        if (code !== '.' && code !== ' ') {
          if (!Object.hasOwn(palette, code)) throw Error('Choose a colour for ' + code + '.');
          this.box(x + i * scale, y + (rows.length - j - 1) * scale, z, (end - i) * scale, scale, depth, palette[code]);
        }
        i = end;
      }
    }
    return this;
  }

  /** Take a snapshot for a cosmetic's model or HeldModels.painted(). */
  build(): CosmeticModel {
    const result: CosmeticModel = { boxes: this.boxes.map((b) => ({ ...b, from: [...b.from], to: [...b.to] })) };
    if (!fitsProp(result)) throw Error('Use 1–256 painted boxes within ±508 cells and at most 262144 cells in total.');
    return result;
  }
}
