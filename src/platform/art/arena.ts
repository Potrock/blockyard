import type { BlockDefinition, Blueprint } from '@platform';
import { marquee, type Glyph } from './marquee';
import { hash3, mixHex } from './pixels';

type Paint = (x: number, y: number) => string;
type Ramp = readonly [base: string, shadow: string];

const INK = '#101b33';
const SEAT = '#20304f';
const GOLD = '#ffc455';
const WHITE = '#fff3da';

const faces: Ramp[] = [
  ['#edb388', '#b37255'],
  ['#bc7b52', '#8c513e'],
  ['#ffd5a0', '#e69864'],
  ['#98553c', '#643636'],
  ['#de9468', '#ab5c44'],
  ['#754234', '#512c2b'],
];
const hair = ['#382639', '#91533c', '#2c2030', '#e59c4c', '#612f32', '#211d2d'];

/**
 * Paint a whole stand as ordinary solid blocks. Each seat tile shows two spectators.
 * Colours, hats and raised arms are baked into the atlas at load, with no scene
 * objects or animation per spectator. Ramps give the fabric its base and shadow.
 */
export function arenaPaint(primary: Ramp, secondary: Ramp, winter = false) {
  const shirts: Ramp[] = [primary, secondary, ['#ecf4ff', '#91aed5'], ['#364972', '#203554']];
  const flat = { color: INK, noise: 0 };
  const panel = (label: string, paint: Paint, glow = 0, light = 0): BlockDefinition => ({
    label,
    texture: { side: { paint }, all: flat },
    glow,
    light,
    breakable: false,
    picker: false,
  });

  // Bake light falloff into the palette. Keep faces visible in the
  // front seats and jerseys subdued higher up.
  const jerseys = [0, 2, 1, 1, 0, 1, 3, 0, 1, 0, 0, 1, 0, 3, 2, 1, 3, 2, 1, 3];
  function fan(i: number, upper: boolean) {
    const dim = (upper ? 0.56 : 0.2) + ((i * 7) % 5) * 0.056;
    const tone = (color: string) => mixHex(color, '#0c1a39', dim);
    const [skin, shade] = faces[i % faces.length].map(tone);
    const [shirt, hem] = shirts[jerseys[i]].map(tone);
    const cut = tone(hair[(i * 5 + (i >> 2)) % hair.length]);
    const collar = tone(WHITE);
    const hat = winter ? i % 3 !== 1 : i % 6 === 2;
    const band = !winter && i % 4 === 0;
    const scarf = i === 10 || i === 11;
    const up = scarf || i === 3 || i === 14 || i === 7;
    const cap = hat ? hem : cut;
    const flash = upper && i === 15;
    const side: Paint = (x, y) => {
      const edge = x === 0 || x === 7;
      const h = y - (scarf ? 3 : i % 3);
      if (flash && (x === 7 || x === 6) && y === 8) return '#ffe6b5';
      if (scarf && y < 3) return y === 1 ? collar : shirt;
      if (up && edge && h >= 0 && h < 9) return h < 3 ? skin : h === 5 ? collar : shirt;
      if (h === 0 && hat && (x === 3 || x === 4)) return collar;
      if (!edge && h >= 1 && h <= 7) {
        if (h === 3 && (hat || band)) return hat ? shirt : collar;
        if (h <= 2 || (h === 3 && x <= 3) || (h <= 4 && x === 1)) return cap;
        if (h === 5 && (x === 2 || x === 5)) return INK;
        if (h === 7 && i % 4 === 0 && (x === 3 || x === 4)) return collar;
        return x === 6 || h === 7 ? shade : skin;
      }
      if (h === 8 && (x === 3 || x === 4)) return shade;
      if (h >= 8 && h <= 13) {
        if (edge && h >= 12) return up ? INK : shade;
        if ((winter && h === 11) || (h === 9 && (x === 3 || x === 4))) return collar;
        if (i % 4 === 0 && x === 4 && h > 10) return collar;
        return x === 7 || h === 13 ? hem : shirt;
      }
      return h >= 14 || edge ? INK : SEAT;
    };
    const top: Paint = (x, y) => {
      if (x >= 1 && x <= 6 && y >= 5 && y <= 10) return cap;
      return y >= 3 && y <= 11 ? hem : SEAT;
    };
    return { side, top };
  }

  const spectators = (pair: number, upper = false): BlockDefinition => {
    const i = (Math.abs(Math.floor(pair)) % (jerseys.length / 2)) * 2;
    const people = [fan(i, upper), fan(i + 1, upper)];
    const both = (face: 'side' | 'top') => ({ paint: (x: number, y: number) => people[x >> 3][face](x & 7, y) });
    return { label: 'Fans', texture: { side: both('side'), top: both('top'), bottom: flat }, breakable: false, picker: false };
  };

  const padding = panel('Padding', (x, y) => {
    if (y === 0 || y === 12) return '#435f80';
    if (y < 3) return primary[y - 1];
    if (y === 13) return GOLD;
    if (x === 0 || y >= 14) return INK;
    return x === 1 || y === 4 ? '#324b70' : SEAT;
  });
  const edge = winter ? '#91defc' : '#ffbf62';
  const dark = mixHex(primary[1], INK, 0.55);
  const stripe = mixHex(primary[0], INK, 0.3);
  const steps = panel('Aisle', (x, y) => {
    if (x < 2 || x > 13) return y % 8 === 1 ? edge : SEAT;
    if (y % 8 === 1) return '#536885';
    return y % 8 < 2 ? INK : '#293855';
  });
  const gate = (top: boolean) =>
    panel('Entrance', (x, y) => {
      const outer = Math.abs(x - 7.5);
      if (top && y < 4) return outer < 5 && y > 0 && y < 3 ? edge : dark;
      if (outer > 6) return SEAT;
      if (outer > 5) return stripe;
      if (!top && y >= 12) return y === 12 ? '#435772' : '#283e5b';
      return '#080f22';
    });

  const rail = panel('Balcony', (x, y) => {
    if (y === 2 || y === 13) return stripe;
    if (y < 4 || y > 11) return INK;
    if (y === 8 && (x & 3) < 2) return edge;
    return y < 8 ? '#203358' : '#142443';
  });
  const flag = panel('Team colours', (x, y) => {
    if (y === 2 || y === 13) return stripe;
    if (y < 2 || y > 13) return INK;
    const p = (x + (y >> 1)) & 15;
    if (p < 2) return INK;
    if (p < 5) return primary[0];
    return p < 12 ? dark : stripe;
  });

  /** One block per letter. Each row is a five-bit mask, high bit at the left. */
  const letter = (rows: Glyph) =>
    panel(
      'Marquee',
      (x, y) => {
        if (y === 1 || y === 14) return stripe;
        if (x < 3 || x > 12 || y < 3 || y > 12) return INK;
        return rows[(y - 3) >> 1] & (16 >> ((x - 3) >> 1)) ? WHITE : INK;
      },
      0.35,
    );

  const screen = (mark: 'chevron' | 'diamond' | 'cube') =>
    panel(
      'LED Board',
      (x, y) => {
        const accent = mark === 'chevron' ? primary[0] : mark === 'diamond' ? edge : secondary[0];
        const dx = Math.abs(x - 7.5),
          dy = Math.abs(y - 7.5);
        if (dy === 6.5) return dark;
        if (dy > 4.5) return INK;
        if (mark === 'chevron') return x + Math.floor(dy) >= 7 && x + Math.floor(dy) < 11 ? accent : INK;
        if (mark === 'diamond') return dx + dy <= 2 ? WHITE : dx + dy <= 5 || (dx > 6 && dy < 1) ? accent : INK;
        if (dx > 4 || dy + dx * 0.5 > 5) return INK;
        return y + dx * 0.5 < 8 ? WHITE : x < 8 ? accent : secondary[1];
      },
      0.18,
      5,
    );

  /** Pass the returned blocks to the shared definition. Call seat() for
   * the exposed surface of each step, counting rows from the playing area. */
  function stands(prefix: string, text = '') {
    if (!/^[a-z][a-z0-9_]*$/.test(prefix)) throw Error('Use a lowercase block prefix.');
    const sign = text.toUpperCase();
    if (!/^[A-Z0-9 -]{0,10}$/.test(sign)) throw Error('Use up to 10 letters, digits, spaces or dashes on the sign.');
    const blocks: Record<string, BlockDefinition> = {};
    function add(id: string, block: BlockDefinition) {
      const name = prefix + '_' + id;
      blocks[name] = block;
      return name;
    }
    const tier = (upper: boolean) =>
      Array.from({ length: jerseys.length / 2 }, (_, i) =>
        add((upper ? 'deck_' : 'fans_') + String.fromCharCode(97 + i), spectators(i, upper)),
      );
    const front = tier(false),
      upper = tier(true);
    const balcony = add('rail', rail),
      banner = add('flag', flag),
      stairs = add('steps', steps);
    const door = add('door', gate(false)),
      lintel = add('lintel', gate(true));
    const letters = Array.from(sign, (char) =>
      add(char === ' ' ? 'space' : char === '-' ? 'dash' : char.toLowerCase(), letter(marquee[char])),
    );
    function seat(column: number, row: number, depth: number, aisle = false, showSign = false) {
      if (aisle) return row === 1 ? door : row === 2 ? lintel : stairs;
      if (row === 3 || row === 9) {
        const index = column + Math.floor(letters.length / 2);
        if (showSign && row === 3 && index >= 0 && index < letters.length) return letters[index];
        return Math.floor((column + 2) / 4) % 2 === 0 ? balcony : banner;
      }
      const choices = row < 3 ? front : upper;
      return choices[hash3(column, row, depth, 31) % choices.length];
    }
    /** A shallow gallery behind the broadcast camera for reverse views.
     * Connect the end stands to it with a one-block shell. All the seats
     * are terrain, including the aisles and the two balcony ribbons. */
    function gallery(bp: Blueprint, floor: number, endX: number, startZ: number, backZ: number) {
      for (let row = 0; row < 15; row++) {
        const step = row < 3 ? 0 : row < 9 ? 1 : 2;
        const x = endX + step;
        const z = backZ - 2 + step;
        const y = floor + row;
        for (let i = -x - 1; i <= x; i++) bp.set(i, y, z, seat(i, row, z, (i + 6) % 12 === 0));
        for (let i = startZ; i < z; i++) {
          const block = seat(i, row, x, i % 9 === 0);
          bp.set(-x - 1, y, i, block).set(x, y, i, block);
        }
      }
    }
    return { blocks, seat, gallery };
  }
  return { spectators, padding, rail, steps, letter, screen, stands };
}
