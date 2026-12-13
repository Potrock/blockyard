import { shape, type Piece } from './geometry';
import { materials, type Finish } from './materials';

/** Street furniture on a sixteenth grid. Keep the outer box identical across
 * art revisions so collision, pivots and neighboring attachments stay put. */
export function marketPiece(kind: 'Lamp' | 'Beacon' | 'Stall', r: number, h: number, finish: Finish) {
  const { dark, base, trim, metal, accent, wood, shadow, stone } = materials(finish);
  const cream = 'birch_planks',
    milk = 'white_wool',
    copper = 'orange_concrete';
  const pieces: Piece[] = [];
  const box = (x: number, y: number, z: number, w: number, a: number, d: number, color: string) => {
    pieces.push([x, y, z, w, a, d, color]);
  };
  const square = (half: number, y: number, t: number, color: string) => box(-half, y, -half, half * 2, t, half * 2, color);
  if (kind !== 'Stall') {
    const lamp = kind === 'Lamp',
      width = r * 4,
      y = 8 * h + 4;
    const frame = finish === 'Midnight' || finish === 'Harbor' ? shadow : dark;
    const band = finish === 'Midnight' ? metal : trim;
    square(8, 0, 2, frame);
    square(7, 2, 1, metal);
    square(6, 3, 3, frame);
    square(5, 6, 1, accent);
    square(4, 7, 2, band);
    square(3, 9, y - 15, frame);
    for (const x of [-3, 2]) for (const z of [-3, 2]) box(x, 10, z, 1, y - 17, 1, metal);
    square(4, y - 6, 1, accent);
    square(4, y - 5, 2, frame);
    square(6, y - 3, 2, band);
    square(width - 2, y - 1, 1, accent);
    square(width, y, 2, frame);
    square(width - 1, y + 2, 1, band);
    if (lamp) {
      const span = width - 2;
      square(span, y + 3, 1, frame);
      square(span - 1, y + 4, 8, 'glowstone');
      square(span - 1, y + 12, 2, 'yellow_concrete');
      for (const x of [-span, span - 2])
        for (const z of [-span, span - 2]) {
          box(x, y + 4, z, 2, 10, 2, frame);
          box(x, y + 5, z, 2, 1, 2, accent);
        }
      for (const k of [-span, span - 1]) {
        box(k, y + 4, 1 - span, 1, 1, 2 * span - 2, frame);
        box(1 - span, y + 4, k, 2 * span - 2, 1, 1, frame);
        box(k, y + 5, -1, 1, 9, 2, frame);
        box(-1, y + 5, k, 2, 9, 1, frame);
        box(k, y + 11, 1 - span, 1, 1, 2 * span - 2, frame);
        box(1 - span, y + 11, k, 2 * span - 2, 1, 1, frame);
        box(k, y + 7, -2, 1, 3, 4, accent);
        box(-2, y + 7, k, 4, 3, 1, accent);
      }
      square(width, y + 14, 1, frame);
      square(width - 1, y + 15, 1, band);
      square(width - 3, y + 16, 1, frame);
      square(Math.max(3, width - 6), y + 17, 1, band);
      square(2, y + 18, 1, frame);
      square(1, y + 19, 1, accent);
    } else {
      square(width - 2, y + 3, 1, frame);
      square(width - 3, y + 4, 1, accent);
      square(width - 4, y + 5, 2, 'glowstone');
      square(width - 5, y + 7, 1, 'neon_yellow');
      for (const a of [-width + 1, width - 3]) {
        box(a, y + 4, -1, 2, 3, 2, band);
        box(-1, y + 4, a, 2, 3, 2, band);
      }
    }
    return shape(pieces, 1 / 16);
  }
  const rim = 4 * (r + 2),
    post = rim - 5,
    top = 4 * (h + r + 7),
    eave = top - 13;
  const counter = 14,
    frame = finish === 'Ember' ? 'oak_log' : dark;
  const canvas = trim === milk ? stone : trim;
  const stripe = finish === 'Midnight' ? base : milk;
  // A framed kiosk with storage drawers, exposed shelves and a plank counter.
  for (const x of [-post, post - 3])
    for (const z of [-post, post - 3]) {
      box(x, 0, z, 3, 3, 3, frame);
      box(x, 3, z, 3, 1, 3, accent);
      box(x, 4, z, 3, eave - 8, 3, frame);
      box(x, eave - 4, z, 3, 2, 3, accent);
      box(x, eave - 2, z, 3, 2, 3, frame);
    }
  const inner = post - 3;
  box(-inner, 0, -post, inner * 2, 2, post * 2, frame);
  box(-inner, 2, -post, inner * 2, 10, post * 2, base);
  box(-inner, 12, -post, inner * 2, 2, post * 2, frame);
  for (const x of [-post, post - 3]) {
    box(x, 0, -inner, 3, 2, inner * 2, frame);
    box(x, 2, -inner, 3, 10, inner * 2, base);
    box(x, 12, -inner, 3, 2, inner * 2, frame);
  }
  box(-post, counter, -inner, 2 * post, 2, 2 * inner, cream);
  box(-inner, counter, -post, 2 * inner, 2, 3, wood);
  box(-inner, counter, inner, 2 * inner, 2, 3, wood);
  box(-post - 1, counter, post, post * 2 + 2, 2, 2, cream);
  for (const x of [-inner + 1, 1]) {
    box(x, 3, post, inner - 2, 8, 1, wood);
    box(x + 1, 4, post + 1, inner - 4, 6, 1, cream);
    box(x + Math.floor(inner / 2) - 2, 8, post + 2, 2, 1, 1, metal);
  }
  // Canvas rolls over the front edge. A darker narrow hem and alternating
  // scallops keep the striped silhouette readable at the far end of a street.
  const lanes = 7;
  for (let i = 0; i < lanes; i++) {
    const x = Math.round(-rim + (2 * rim * i) / lanes),
      width = Math.round(-rim + (2 * rim * (i + 1)) / lanes) - x;
    const color = i % 2 ? stripe : canvas;
    for (let j = 0; j < 6; j++) {
      const end = Math.round(rim * (1 - j / 7));
      box(x, eave + 2 * j, -end, width, 2, 2 * end, color);
    }
    box(x, eave + 12, -2, width, 1, 4, color);
    box(x, eave - 4, rim - 2, width, 4, 2, color);
    box(x + 1, eave - 5, rim - 2, width - 2, 1, 2, color);
    box(x, eave - 2, -rim, width, 2, 2, color);
  }
  box(-post, eave - 2, -inner, 3, 2, 2 * inner, frame);
  box(post - 3, eave - 2, -inner, 3, 2, 2 * inner, frame);
  box(-inner, eave - 2, -post, 2 * inner, 2, 3, frame);
  box(-inner, eave - 2, post - 3, 2 * inner, 2, 3, frame);
  // Keep the produce high enough to show over the lip of each bin.
  for (let i = 0; i < 3; i++) {
    const x = -inner + Math.floor(((2 * i + 1) * inner) / 3) - 2;
    const z = post - 5;
    const fruit = ['red_concrete', copper, 'lime_concrete'][i];
    box(x, counter + 2, z, 4, 2, 5, wood);
    box(x, counter + 3, z + 5, 4, 1, 1, accent);
    box(x, counter + 4, z, 4, 2, 3, fruit);
    box(x, counter + 4, z + 3, 2, 2, 2, fruit);
    box(x + 2, counter + 4, z + 3, 2, 2, 2, i === 1 ? 'yellow_concrete' : fruit);
    box(x + 1, counter + 6, z + 1, 2, 2, 2, fruit);
    box(x + 2, counter + 8, z + 2, 1, 1, 1, 'oak_leaves');
  }
  // A small brass scale and a hanging light under the canopy.
  box(-inner, 22, -post, inner * 2, 1, 5, wood);
  for (const j of [-1, 0, 1]) {
    box(j * 4 - 1, 23, -post + 1, 3, 3, 3, j === 0 ? 'green_wool' : 'light_blue_concrete');
    box(j * 4, 26, -post + 2, 1, 1, 1, accent);
  }
  box(-inner, eave - 9, 1, 1, 9, 1, frame);
  box(-inner - 1, eave - 10, 0, 3, 1, 3, accent);
  box(-inner - 1, eave - 14, 0, 3, 4, 3, 'glowstone');
  box(-inner - 1, eave - 15, 0, 3, 1, 3, frame);
  return shape(pieces, 1 / 16);
}
