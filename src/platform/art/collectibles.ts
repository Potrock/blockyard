import type { CosmeticModel } from '@platform';

/** A small object can use exactly the same painted boxes in the world, an outfit or a hand.
 * Origin on the table, +Y up. Colour roles go from the darkest edge to the brightest glint. */
export type Collectible = 'heart' | 'apple' | 'diamond' | 'emerald' | 'iron' | 'gold';
export type JewelColors = [string, string, string, string, string, string];
const palette: Record<Collectible, JewelColors> = {
  heart: ['#882141', '#bd2042', '#e3294a', '#ff4663', '#ff8a90', '#fff3db'],
  apple: ['#a34b1b', '#da7110', '#f59d12', '#ffca29', '#ffe477', '#fffbd9'],
  diamond: ['#125578', '#137ca6', '#07bfcf', '#43edec', '#98fffb', '#e9ffff'],
  emerald: ['#0e504d', '#078564', '#0bbe71', '#38df78', '#8affb5', '#ecffdd'],
  iron: ['#424d6b', '#5d7492', '#899db3', '#b7cbda', '#e1f3f9', '#ffffff'],
  gold: ['#974212', '#cd6315', '#ef9513', '#ffbf2c', '#ffe485', '#fff9cb'],
};

/** Example sizes and silhouettes. Pass your own colours, or supply your own boxes to `HeldModels.painted`. */
export function collectible(kind: Collectible, colors: JewelColors = palette[kind]): CosmeticModel {
  const boxes: CosmeticModel['boxes'] = [];
  function box(tone: number | string, x: number, y: number, z: number, width: number, height: number, depth: number, round = 0) {
    const color = typeof tone === 'string' ? tone : colors[tone];
    boxes.push({ color, from: [x - width / 2, y, z - depth / 2], to: [x + width / 2, y + height, z + depth / 2], round });
  }
  // A strip across a cut stone with an edge and two angled reflections on either face.
  function facet(y: number, width: number, depth: number, tone: number, bright: number, rim = 0) {
    box(rim, 0, y, 0, width, .5, depth);
    box(tone, 0, y, 0, width - .5, .5, depth + .5);
    if (width < 2) return;
    const w = Math.round(width * .75) / 4;
    for (const s of [-1, 1]) {
      box(bright, -.25 * width, y, s * (depth / 2 + .125), w, .5, .25);
      box(Math.max(1, tone - 1), .25 * width, y, s * (depth / 2 + .125), w + .25, .5, .25);
    }
  }
  switch (kind) {
    case 'apple': {
      // Two cheeks tucked into the stem, with a warm bounce light at the foot.
      box(1, 0, 0, 0, 4.75, 2, 4, .85);
      box(2, 0, .5, 0, 5.75, 4, 5.5, 1.35);
      box(2, 0, 1, 0, 6.5, 4.75, 6, 1.85);
      box(3, 0, 1.75, 0, 7.5, 4, 6.5, 1.85);
      for (const side of [-1, 1]) {
        box(3, side * 1.75, 2.75, 0, 4, 3.75, 5.5, 1.5);
        box(4, side * 1.75, 5, 0, 3.25, 1.5, 4, .75);
        box(4, -1.625, 3.25, side * 3, 1.75, 1.75, .75, .25);
        box(5, -1.75, 4, side * 3.25, 1, 1, .5, .125);
        box(5, -.5, 4.75, side * 3, .5, .5, .5);
        box(2, 1.25, 2.25, side * 2.875, .5, .5, .5);
        box(2, 1.875, 2.75, side * 2.875, .25, .25, .5);
      }
      box('#71391d', -.125, 5.5, 0, .75, 1.75, .75, .15);
      box('#8e4f25', -.5, 7, 0, .75, .75, .75, .15);
      box('#b5793f', -.625, 7.5, 0, .75, .5, .75);
      box('#257541', .875, 6.5, 0, 1.5, .5, 1);
      box('#479b34', 1.625, 6.75, 0, 2.5, 1, 1.5, .25);
      box('#8cca32', 2.125, 7.5, 0, 2.25, 1, 1.5, .25);
      box('#c1e444', 3, 8.25, 0, 1, .5, 1);
      box('#cdeb5d', 1.75, 7.25, .75, 1.25, .25, .25);
      break;
    }
    case 'heart': {
      // The silhouette reads from either side, even while the pickup is spinning.
      for (let i = 0; i < 9; i++) {
        const w = 1 + i;
        const d = Math.min(1 + i * .5, 3);
        box(0, 0, i * .5, 0, w, .5, d);
        box(1, 0, i * .5, 0, w - .5, .5, d + .5);
        if (i > 0) box(i < 4 ? 2 : 3, 0, i * .5, 0, w - 1, .5, d + 1);
      }
      for (const side of [-1, 1]) {
        box(1, side * 2.25, 4, 0, 4.5, 2.5, 3.5, .5);
        box(2, side * 2.25, 5, 0, 3.5, 2.25, 3, .5);
        box(3, side * 2, 3.5, 0, 4, 2.5, 4, .25);
        box(3, side * 2.25, 5, 0, 3, 1.75, 3.75, .25);
        box(4, side * 2.25, 6.5, 0, 2.5, .75, 2.5, .25);
        box(4, -2.5, 4.75, side * 2, 1.5, 1.25, .25);
        box(5, -2.75, 5, side * 2, 1, 1, .5);
        box(5, -1.625, 5.75, side * 2, .5, .5, .25);
        box(4, 2.5, 3.25, side * 2, 1, .5, .25);
        box(4, 2, 2.75, side * 2, .75, .5, .25);
      }
      break;
    }
    case 'diamond':
      for (let i = 0; i < 10; i++) facet(i * .5, i + 1, Math.min(6, 1 + i * .5), i < 3 ? 1 : 2, i < 3 ? 3 : 4);
      facet(5, 10, 6, 4, 5, 1);
      for (let i = 0; i < 4; i++) facet(5.5 + i * .5, 9 - i, 5.5 - i * .5, 3, 4, 2);
      box(4, 0, 7, 0, 5.5, .75, 3.5, .25);
      box(5, -2, 6, 2.75, 1.5, 1, .5);
      break;
    case 'emerald':
      for (let i = 0; i < 17; i++) {
        const inset = Math.max(0, Math.abs(i - 8) - 4);
        facet(i * .5, 7 - inset, 4.5 - inset * .5, i < 3 ? 2 : 3, i < 14 ? 4 : 5, i < 9 ? 0 : 1);
      }
      for (const side of [-1, 1]) {
        box(2, .25, 2, side * 2.5, 2.5, 4.5, .5);
        box(3, -.25, 4, side * 2.75, 1.5, 2.5, .25);
        box(5, -1.5, 5.5, side * 2.5, 1, 1.25, .5);
        box(5, -.625, 6.5, side * 2.25, .75, .75, .25);
      }
      break;
    case 'gold':
    case 'iron': {
      // Cast ingot with sloping walls, a polished lip and a stamped maker's mark.
      box(0, 0, 0, 0, 10, 1, 5, .25);
      box(2, 0, .5, 0, 10, 1, 5, .25);
      box(3, 0, 1.25, 0, 9.5, 1, 4.5, .25);
      box(4, 0, 2.25, 0, 9, .5, 4, .25);
      box(3, 0, 2.5, 0, 8, .25, 3);
      box(2, 0, 2.75, 0, 2.5, .25, 2.25);
      box(4, 0, 3, 0, 1.5, .25, 1.25);
      for (const side of [-1, 1]) {
        box(5, -2.5, 2.25, 1.875 * side, 2, .5, .25);
        box(4, -3, 1.25, 2.125 * side, 1, 1, .25);
        box(3, -3.5, .5, 2.375 * side, 1, .75, .25);
        box(1, 3.5, .5, 2.375 * side, .5, .75, .25);
      }
      break;
    }
  }
  return { boxes };
}
