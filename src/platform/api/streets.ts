import { shape, type Piece } from './geometry';
import { materials, type Finish } from './materials';

export type StreetPiece = 'Sign' | 'Stand' | 'Planter' | 'Arch' | 'Gate' | 'Fence' | 'Wall' | 'Bridge' | 'Platform' | 'Podium' | 'Ball';

/** A common set of feet, capstones, rails and wayfinding marks. Keep the old outer dimensions. */
export function streetPiece(name: StreetPiece, r: number, h: number, finish: Finish) {
  const { dark, base, trim, metal, accent, light, shadow, wood, sprout, foliage, stone } = materials(finish);
  const pieces: Piece[] = [];
  const box = (x: number, y: number, z: number, w: number, a: number, d: number, color: string) =>
    pieces.push([x, y, z, w, a, d, color]);
  const square = (a: number, y: number, t: number, color: string) => box(-a, y, -a, 2 * a, t, 2 * a, color);
  const size = 1 / 8;
  if (name === 'Sign' || name === 'Stand') {
    const stand = name === 'Stand', a = 4 * (r + 1), y = 4 * h;
    const foot = stand ? 4 * r : 6;
    square(foot, 0, 2, metal);
    square(foot - 2, 2, 2, dark);
    square(3, 4, y - 4, dark);
    square(4, 4, 1, accent);
    square(4, y - 2, 2, trim);
    box(-a, y, -4, a * 2, 16, 8, dark);
    box(1 - a, y + 1, 4, a * 2 - 2, 14, 1, base);
    box(2 - a, y + 2, 5, a * 2 - 4, 12, 1, trim);
    for (const x of [1 - a, a - 3]) for (const dy of [1, 13]) box(x, y + dy, 5, 2, 2, 1, accent);
    if (stand) {
      for (let i = 0; i < 5; i++) {
        const w = i === 0 ? 5 : 5 - i;
        for (const dy of [7 - i, 8 + i]) box(-w, y + dy, 5, 2 * w, 1, 1, light);
      }
      box(-2, y + 6, 5, 4, 4, 1, accent);
      for (const x of [4 - a, a - 6]) box(x, y + 6, 5, 2, 4, 1, accent);
    } else {
      box(5 - a, y + 7, 5, a * 2 - 10, 2, 1, light);
      for (let i = 0; i < 4; i++) {
        const x = a - 9 - i;
        for (const dy of [6 - i, 9 + i]) box(x, y + dy, 5, 3, 1, 1, light);
      }
      box(5 - a, y + 6, 5, 2, 4, 1, accent);
    }
    return shape(pieces, 1 / 16);
  }
  if (name === 'Planter') {
    const a = 2 * (r + 1), y = 2 * h;
    square(a - 2, 0, 2, dark);
    square(a - 1, 2, y - 4, base);
    for (const x of [1 - a, a - 3]) for (const z of [1 - a, a - 3]) box(x, 2, z, 2, y - 4, 2, wood);
    square(a, y - 2, 2, trim);
    square(a - 1, y - 1, 1, dark);
    const flowers = ['red_wool', 'yellow_concrete', 'white_wool', 'orange_concrete'];
    let i = 0;
    const flower = (x: number, z: number, t: number) => {
      box(x - 1, y, z - 1, 3, 2, 3, foliage);
      box(x, y + 1, z, 1, t - 1, 1, sprout);
      const offset = x < 0 ? -1 : 1;
      box(x + offset, y + 2, z, 1, 1, 1, sprout);
      const c = flowers[i++ % flowers.length];
      box(x - 1, y + t, z, 3, 1, 1, c);
      box(x, y + t, z - 1, 1, 1, 3, c);
      box(x, y + t, z, 1, 1, 1, c === light || c === accent ? 'orange_concrete' : accent);
    };
    for (const z of [3 - a, a - 4]) for (const x of [3 - a, a - 4]) flower(x, z, 3 + i % 2);
    flower(0, 0, 5);
    if (a > 6) for (const s of [-1, 1]) {
      flower(s * (a - 3), 0, 4);
      flower(0, s * (a - 3), 3);
    }
    return shape(pieces, size);
  }

  if (name === 'Arch' || name === 'Gate' || name === 'Fence' || name === 'Wall') {
    const a = 2 * r + 8, tall = name === 'Gate' || name === 'Arch';
    const y = (h + (tall ? 7 : 0)) * 2, w = a - 6;
    for (const x of [4 - a, a - 4]) {
      box(x - 3, 0, -3, 6, 2, 6, stone);
      box(x - 2, 2, -2, 4, y - 3, 4, dark);
      box(x - 3, y - 1, -3, 6, 1, 6, base);
      box(x - 4, y, -4, 8, 1, 8, trim);
      box(x - 3, y + 1, -3, 6, 1, 6, dark);
      if (tall) {
        for (const level of [2, y - 5]) box(x - 3, level, -3, 6, 1, 6, metal);
        box(x - 1, y - 4, 2, 2, 2, 1, 'glowstone');
        box(x - 1, 4, 2, 2, y - 10, 1, base);
      }
    }
    if (name === 'Arch') {
      box(-w, y - 2, -2, 2 * w, 3, 4, dark);
      box(-a + 2, y + 1, -3, 2 * a - 4, 2, 6, base);
      box(-a + 3, y + 3, -2, 2 * a - 6, 1, 4, trim);
      for (const z of [-3, 2]) {
        box(-w, y - 1, z, 2 * w, 1, 1, trim);
        box(-3, y - 2, z, 6, 4, 1, dark);
        box(-2, y - 1, z, 4, 2, 1, accent);
      }
      for (let i = 0; i < 3; i++) for (const x of [-w, w - 3 + i]) box(x, y - 3 - i, -2, 3 - i, 1, 4, base);
    } else if (name === 'Wall') {
      box(-w, 0, -2, w * 2, y - 1, 4, dark);
      for (let j = 0; j < y - 2; j += 3) {
        for (let i = 0; i < 2 * w;) {
          const width = Math.min(w * 2 - i, i === 0 && j % 2 ? 3 : 6);
          for (const z of [-3, 2]) box(i - w, j, z, width, 2, 1, (i + j) % 4 ? base : wood);
          i += width;
        }
      }
      box(-w, y - 1, -3, w * 2, 1, 6, trim);
    } else if (name === 'Gate') {
      box(-w, 0, -1, 2 * w, y - 2, 2, dark);
      for (let x = -w; x < w; x += 2) box(x, 1, 1, 2, y - 4, 1, x % 4 ? base : wood);
      for (const y0 of [2, y - 6]) {
        box(-w, y0, 2, 2 * w, 2, 1, trim);
        for (const x of [-w, w - 3]) box(x, y0, 2, 3, 2, 1, metal);
      }
      box(-1, 0, 1, 2, y - 2, 2, dark);
      for (const x of [-3, 1]) {
        box(x, y / 2 - 3, 2, 2, 4, 1, metal);
        box(x, y / 2 - 2, 3, 2, 2, 1, accent);
      }
    } else {
      for (const level of [2, y - 2]) box(-w, level, -1, 2 * w, 2, 2, dark);
      for (let x = -w + 1; x < w; x += 4) {
        box(x, 1, 1, 2, y - 1, 1, base);
        box(x, y, 1, 2, 1, 1, trim);
        box(x, y - 2, 1, 1, 1, 1, metal);
      }
    }
    return shape(pieces, size);
  }

  if (name === 'Ball') {
    const radius = r * 2, half = h * 2;
    const ring = (y: number) => Math.max(1, Math.round(radius * Math.sqrt(1 - ((y + .5 - half) / half) ** 2)));
    const stripe = (y: number) => {
      const band = Math.abs(2 * y + 1 - 2 * half);
      return band < 3 ? accent : band < 7 ? base : band > half * 1.6 ? dark : trim;
    };
    for (let y = 0; y < 2 * half;) {
      const a = ring(y), color = stripe(y);
      let end = y + 1;
      while (end < 2 * half && ring(end) === a && stripe(end) === color) end++;
      const extent = (z: number) => Math.round(Math.sqrt(a * a - (z + .5) ** 2));
      for (let z = -a; z < a;) {
        const halfWidth = extent(z);
        let next = z + 1;
        while (next < a && extent(next) === halfWidth) next++;
        box(-halfWidth, y, z, 2 * halfWidth, end - y, next - z, color);
        z = next;
      }
      y = end;
    }
    return shape(pieces, size);
  }

  const a = r * 2 + 6, b = r * 2 + 2, y = (h - 1) * 2;
  if (name === 'Bridge') {
    for (const z of [-b, b - 2]) {
      for (const x of [-a, a - 3]) {
        box(x, 0, z, 3, y + 3, 2, dark);
        box(x, y + 3, z, 3, 1, 2, accent);
      }
      box(-a + 3, y + 2, z, 2 * a - 6, 1, 2, trim);
      for (let x = 6 - a; x < a - 3; x += 4) box(x, y, z, 1, 2, 1, dark);
    }
    for (const z of [-b + 2, b - 4]) {
      box(-a, y - 3, z, 2 * a, 2, 2, dark);
      for (const x of [-a, a - 4]) box(x, 0, z, 4, y - 3, 2, stone);
    }
    for (let x = -a; x < a; x += 2) {
      box(x, y - 1, 2 - b, 2, 1, 2 * b - 4, x % 4 ? wood : base);
      for (const z of [3 - b, b - 4]) box(x, y - 1, z, 1, 1, 1, metal);
    }
  } else {
    box(1 - a, 0, 1 - b, 2 * a - 2, 1, 2 * b - 2, dark);
    box(2 - a, 1, 2 - b, 2 * a - 4, y - 3, 2 * b - 4, shadow);
    for (const x of [1 - a, a - 4]) for (const z of [1 - b, b - 4]) box(x, 1, z, 3, y - 3, 3, dark);
    box(-a, y - 2, -b, a * 2, 1, b * 2, trim);
    box(1 - a, y - 1, 1 - b, 2 * a - 2, 1, 2 * b - 2, base);
    for (const x of [1 - a, a - 4]) for (const z of [1 - b, b - 4]) box(x, y - 1, z, 3, 1, 3, accent);
    for (const z of [2 - b, b - 3]) box(-3, 1, z, 6, 1, 1, 'neon_cyan');
    if (name === 'Podium') {
      square(r * 2, y, 1, dark);
      square(r * 2 - 1, y + 1, 2, trim);
      square(r * 2 - 1, y + 3, 1, accent);
      square(r * 2 - 2, y + 3, 1, base);
    } else {
      for (let i = 0; i < 3; i++) for (const x of [-2 - i * 2, i * 2]) box(x, y - 1, i * 2 - 3, 2, 1, 3, trim);
    }
  }
  return shape(pieces, size);
}
