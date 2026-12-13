import { shape, type Piece } from './geometry';
import { materials, type Finish } from './materials';

export type Furniture = 'Chair' | 'Bench' | 'Sofa' | 'Table' | 'Bookshelf';

/** The dimensions stay on the original quarter-block grid. Use sixteenths inside that
 * footprint, so existing placements, platforms and physics keep their authored bounds. */
export function furniture(kind: Furniture, r: number, h: number, finish: Finish) {
  const { dark, base, trim, light, metal, accent, shadow, wood } = materials(finish);
  const pieces: Piece[] = [];
  const box = (x: number, y: number, z: number, w: number, a: number, d: number, color: string) =>
    pieces.push([x, y, z, w, a, d, color]);
  const half = (kind === 'Chair' || kind === 'Bookshelf' ? r : r + 2) * 4;
  const width = half * 2;
  const top = (h + 2) * 4;
  const seat = h + 5;
  const size = 1 / 16;
  if (kind === 'Bookshelf') {
    const tiers = Math.ceil((h + 2) / 3), height = tiers * 12;
    const books = [trim, 'red_wool', light, 'cyan_concrete', 'blue_concrete', accent, 'orange_concrete'];
    box(2, 1, 0, width - 4, height - 2, 1, shadow);
    for (const x of [0, width - 2]) {
      box(x, 2, 0, 2, height - 5, 11, dark);
      box(x, 2, 11, 2, height - 5, 1, base);
      for (const y of [3, height - 5]) box(x, y, 11, 2, 1, 1, accent);
    }
    box(0, 0, 0, width, 2, 12, dark);
    box(0, height - 3, 0, width, 1, 11, trim);
    box(0, height - 2, 0, width, 2, 12, base);
    for (let row = 0; row < tiers; row++) {
      const y = 2 + row * 11;
      box(2, y, 1, width - 4, 1, 11, base);
      let x = 2;
      for (let i = 0; x < width - 4; i++) {
        const seed = i * 5 + row * 7;
        const c = books[(seed + row * 3) % books.length];
        const left = width - x - 2;
        if (left >= 7 && left < 12 && row % 2 === 0) {
          for (let j = 0; j < 3; j++) {
            const w = left - j - 1;
            box(x + (j % 2), y + 1 + j * 2, 3, w, 1, 7, light);
            box(x + (j % 2), y + 2 + j * 2, 3, w, 1, 7, books[(row + j) % books.length]);
          }
          break;
        }
        const w = Math.min(left, 2 + seed % 3);
        const t = 6 + seed % 4, d = 7 + seed % 2;
        box(x, y + 1, 2, w, t, d, c);
        box(x, y + (i % 2 ? 2 : t - 1), d + 1, w, 1, 1, i % 2 ? accent : light);
        x += w;
      }
    }
    return shape(pieces, size);
  }

  if (kind === 'Table') {
    const height = (h - 1) * 4;
    for (const x of [1, width - 4]) {
      for (const z of [1, 12]) {
        box(x, 0, z, 3, 1, 3, metal);
        box(x, 1, z, 3, height - 4, 3, dark);
        box(x, height - 4, z, 3, 1, 3, accent);
      }
      if (height > 8) box(x, 3, 4, 3, 2, 8, dark);
    }
    if (height > 8) box(4, 3, 7, width - 8, 2, 2, dark);
    box(1, height - 3, 1, width - 2, 1, 14, trim);
    box(0, height - 2, 0, width, 1, 16, dark);
    for (let i = 0; i < 4; i++) {
      box(0, height - 1, i * 4, width, 1, 4, i % 2 ? base : wood);
      for (const x of [1, width - 2]) box(x, height - 1, i * 4 + 1, 1, 1, 1, metal);
    }
    for (const x of [half - 6, half + 4]) box(x, height - 1, 0, 2, 1, 16, light);
    box(half - 4, height - 1, 0, 8, 1, 16, trim);
    for (const z of [0, 15]) box(half - 4, height - 3, z, 8, 2, 1, trim);
    for (const z of [4, 10]) box(half - 2, height - 1, z, 4, 1, 2, accent);
    box(half - 4, height - 1, 6, 8, 1, 4, light);
    box(half - 2, height - 1, 6, 4, 1, 4, accent);
    return shape(pieces, size);
  }

  if (kind === 'Sofa') {
    for (const x of [2, width - 5]) for (const z of [2, 11]) box(x, 0, z, 3, 3, 3, dark);
    box(1, 3, 1, width - 2, 2, 14, dark);
    box(0, 5, 0, width, seat - 4, 15, base);
    box(1, seat + 1, 0, width - 2, top - seat - 2, 3, base);
    box(2, top - 1, 1, width - 4, 1, 2, trim);
    for (const x of [0, width - 4]) {
      box(x, seat + 1, 2, 4, 5, 13, trim);
      box(x + 1, seat + 6, 3, 2, 1, 11, trim);
      box(x + 1, seat + 2, 15, 2, 3, 1, base);
      box(x + 1, seat + 3, 15, 2, 1, 1, accent);
    }
    const count = width > 36 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const x = 4 + Math.floor((width - 8) * i / count);
      const w = 4 + Math.floor((width - 8) * (i + 1) / count) - x;
      box(x, seat + 1, 3, w, 2, 13, trim);
      box(x, seat + 3, 4, w - 1, 1, 11, base);
      box(x, seat + 4, 3, w - 1, top - seat - 6, 2, trim);
      box(x + 1, seat + 5, 5, w - 3, top - seat - 8, 1, trim);
      box(x + Math.floor(w / 2) - 1, Math.floor((seat + 3 + top) / 2), 5, 2, 1, 1, accent);
    }
    // Separate cushions, a piped edge and an embroidered throw pillow.
    box(5, seat + 4, 6, 6, 6, 2, light);
    box(6, seat + 5, 8, 4, 4, 1, 'red_wool');
    box(7, seat + 6, 8, 2, 2, 1, accent);
    return shape(pieces, size);
  }

  // Bench and chair share a frame. The high cuts carry a slatted sunshade.
  const canopy = h === 7;
  const back = canopy ? top - 12 : top;
  for (const x of [1, width - 4]) {
    for (const z of [1, 12]) {
      box(x, 0, z, 3, 2, 3, metal);
      box(x, 2, z, 3, seat - 4, 3, dark);
      box(x, 2, z, 3, 1, 3, accent);
    }
    box(x, seat - 2, 0, 3, 2, 16, dark);
    box(x, seat, 0, 3, (canopy ? top - 3 : back - 2) - seat, 3, dark);
    box(x, seat, 11, 3, 5, 3, dark);
    box(x - 1, seat + 5, 2, 5, 2, 13, base);
    box(x - 1, seat + 6, 2, 5, 1, 1, accent);
    box(x + 1, seat - 1, 15, 1, 1, 1, accent);
  }
  box(4, seat - 3, 7, width - 8, 2, 2, dark);
  for (let i = 0; i < 4; i++) {
    box(0, seat, 1 + i * 4, width, 1, 3, base);
    for (const x of [5, width - 6]) box(x, seat, 2 + i * 4, 1, 1, 1, metal);
  }
  if (kind === 'Chair') {
    box(4, seat + 4, 1, width - 8, back - seat - 6, 2, trim);
    box(5, seat + 5, 3, width - 10, back - seat - 8, 1, trim);
    box(half - 1, back - 7, 4, 2, 2, 1, accent);
  } else {
    for (let y = seat + 4; y < back - 2; y += 4) {
      box(1, y, 3, width - 2, Math.min(3, back - 2 - y), 1, trim);
      for (const x of [2, width - 3]) box(x, y + 1, 3, 1, 1, 1, accent);
    }
  }
  box(0, back - 2, 0, width, 2, 4, dark);
  box(1, back - 1, 0, width - 2, 1, 4, base);
  if (canopy) {
    for (const x of [1, width - 4]) box(x, top - 4, 0, 3, 2, 16, dark);
    for (let x = 0; x < width; x += 4) {
      const awning = x % 8 ? light : trim;
      box(x, top - 2, 0, 4, 2, 16, awning);
      box(x, top - 4, 15, 4, 2, 1, awning);
    }
  }
  return shape(pieces, size);
}
