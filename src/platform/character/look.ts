/**
 * A character's look: the platform's people (players' avatars, a game's townsfolk and monsters),
 * built as Call of Blocky's and Blockfront's micro-voxel figures from it (`build.ts`). Styles by
 * name, colours as CSS hex. Everything is optional (the platform's own fills in).
 */
export interface CharacterLook {
  /** The body: `slim`, `broad` or `heavy`; `curvy` gives it a bust and a narrower waist. */
  build?: CharacterBuild;
  curvy?: boolean;
  /** Skin, and the pupils'. */
  skin?: string;
  eyes?: string;
  hair?: HairStyle;
  hairColor?: string;
  facialHair?: FacialHair;
  /**
   * Something about the face: long lashes, lipstick (and blush), freckles, sunglasses, specs;
   * glowing eyes (a monster's: `eyes` is their colour), or a skull's (glowing in their sockets).
   */
  face?: FaceDetail;
  top?: TopStyle;
  topColor?: string;
  /** Embroidered on the top, under outerwear. Auto puts the house cube on a tee. */
  emblem?: Emblem;
  /** A second colour for the top: a tie, stripes, panels, drawstrings, a print. */
  accent?: string;
  bottom?: BottomStyle;
  bottomColor?: string;
  shoes?: ShoeStyle;
  shoeColor?: string;
  /** Fitted headwear. An equipped hat can take its place. */
  hat?: HeadWear;
  /** Tailored pieces use the same rig and palette as skin and clothes. */
  gloves?: GloveStyle;
  gloveColor?: string;
  hatColor?: string;
  outerwear?: Outerwear;
  /** One or two printed digits on a jersey. Keep a leading zero, or use '' to clear. */
  jerseyNumber?: string;
  neckwear?: Neckwear;
  trim?: string;
  /** Worn thin: holes and frayed hems in the clothes (a zombie's). */
  ragged?: boolean;
  /** Its hair cut close under a hat (set by the platform while a hat's worn). */
  hatHair?: boolean;
}

/**
 * What a game dresses players' avatars in (`player.setUniform`): a team's colours, its kit, over what
 * they chose; `hatHair` cuts their hair close, under a helmet or hat the game puts on them itself.
 */
const GARMENTS = ['top', 'topColor', 'accent', 'bottom', 'bottomColor', 'shoes', 'shoeColor', 'hatHair', 'gloves', 'gloveColor', 'hat', 'hatColor', 'outerwear', 'jerseyNumber', 'neckwear', 'trim', 'emblem'] as const;
export type Uniform = Pick<CharacterLook, (typeof GARMENTS)[number]>;

/** Match the player's hair under a Locker accessory in the game, previews and Studio. */
export function underHat(look: CharacterLook, item?: { slot: string; hair?: 'keep' | 'tuck' }): CharacterLook {
  return item?.slot === 'hat' ? { ...look, hatHair: item.hair !== 'keep', hat: 'none' } : look;
}
export type Emblem = 'auto' | 'none' | 'cube' | 'heart' | 'wings' | 'compass';
export type GloveStyle = 'bare' | 'leather' | 'wraps' | 'padded' | 'fingerless';
export type Outerwear = 'none' | 'poncho' | 'vest' | 'plated' | 'varsity' | 'jersey';
export type Neckwear = 'none' | 'scarf' | 'bandana' | 'bowtie';

export type CharacterBuild = 'slim' | 'broad' | 'heavy';
export type HairStyle = 'short' | 'crew' | 'buzz' | 'slick' | 'swept' | 'long' | 'pomp' | 'bob' | 'pony' | 'bun' | 'afro' | 'mohawk' | 'bald';
export type FacialHair = 'none' | 'stubble' | 'moustache' | 'goatee' | 'beard';
export type FaceDetail = 'plain' | 'lashes' | 'lipstick' | 'freckles' | 'shades' | 'specs' | 'glow' | 'skull';
export type TopStyle = 'tee' | 'shirt' | 'hoodie' | 'sweater' | 'suit' | 'jacket' | 'track' | 'camp' | 'aloha' | 'tank' | 'tunic' | 'apron' | 'ribs';
export type BottomStyle = 'trousers' | 'jeans' | 'shorts' | 'skirt' | 'joggers';
export type ShoeStyle = 'sneakers' | 'shoes' | 'boots' | 'flats';
export type HeadWear = 'none' | 'crown' | 'fedora' | 'cap' | 'brim' | 'pilot' | 'beanie' | 'hockey';

/** The styles, in the order the locker lists them. */
export const STYLES = {
  build: ['slim', 'broad', 'heavy'] as CharacterBuild[],
  hair: ['short', 'crew', 'buzz', 'slick', 'swept', 'long', 'pomp', 'bob', 'pony', 'bun', 'afro', 'mohawk', 'bald'] as HairStyle[],
  facialHair: ['none', 'stubble', 'moustache', 'goatee', 'beard'] as FacialHair[],
  face: ['plain', 'lashes', 'lipstick', 'freckles', 'shades', 'specs', 'glow', 'skull'] as FaceDetail[],
  top: ['tee', 'shirt', 'hoodie', 'sweater', 'suit', 'jacket', 'track', 'camp', 'aloha', 'tank', 'tunic', 'apron', 'ribs'] as TopStyle[],
  bottom: ['trousers', 'jeans', 'shorts', 'skirt', 'joggers'] as BottomStyle[],
  shoes: ['sneakers', 'shoes', 'boots', 'flats'] as ShoeStyle[],
  hat: ['none', 'crown', 'fedora', 'cap', 'brim', 'pilot', 'beanie', 'hockey'] as HeadWear[],
  gloves: ['bare', 'leather', 'wraps', 'padded', 'fingerless'] as GloveStyle[],
  outerwear: ['none', 'poncho', 'vest', 'plated', 'varsity', 'jersey'] as Outerwear[],
  neckwear: ['none', 'scarf', 'bandana', 'bowtie'] as Neckwear[],
  emblem: ['auto', 'none', 'cube', 'heart', 'wings', 'compass'] as Emblem[],
};

/** The platform's own person: what's left out of a look. */
export const PLAIN_LOOK: Required<CharacterLook> = {
  build: 'broad',
  curvy: false,
  skin: '#e0a882',
  eyes: '#4a2e1a',
  hair: 'short',
  hairColor: '#3b2619',
  facialHair: 'none',
  face: 'plain',
  top: 'tee',
  topColor: '#2a8f8a',
  accent: '#eeeeea',
  bottom: 'jeans',
  bottomColor: '#3d5f8f',
  shoes: 'sneakers',
  shoeColor: '#222226',
  hat: 'none',
  gloves: 'bare',
  gloveColor: '#723d30',
  hatColor: '#482f38',
  outerwear: 'none',
  jerseyNumber: '',
  neckwear: 'none',
  trim: '#efbc63',
  ragged: false,
  hatHair: false,
  emblem: 'auto',
};

/** The fields, in the order a look's address keeps them. */
const KEYS = Object.keys(PLAIN_LOOK) as (keyof CharacterLook)[];
const COLOURS = new Set<keyof CharacterLook>(['skin', 'eyes', 'hairColor', 'topColor', 'accent', 'bottomColor', 'shoeColor', 'hatColor', 'gloveColor', 'trim']);
const FLAGS = new Set<keyof CharacterLook>(['curvy', 'ragged', 'hatHair']);
const CHOICES: Partial<Record<keyof CharacterLook, readonly string[]>> = STYLES;

/** The address a character's model goes by (`character:` and what differs from the plain look). */
export const CHARACTER_SCHEME = 'character:';

export function isJerseyNumber(v: unknown): v is string {
  return typeof v === 'string' && /^\d{0,2}$/.test(v);
}

function validStyle(k: keyof CharacterLook, v: string) {
  return k === 'jerseyNumber' ? isJerseyNumber(v) : CHOICES[k]?.includes(v);
}

function hex(c: string) {
  if (!/^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return null;
  const h = c.replace('#', '').toLowerCase();
  return h.length === 3 ? h.replace(/./g, '$&$&') : h;
}

/** Only clothes can travel in a uniform. Check this at runtime too, including for plain JS games.
 * Keep explicit defaults (bare hands, no hat) so an outer layer can remove an inner piece. */
export function uniformOver(...layers: (Uniform | null | undefined)[]): Uniform {
  const out: Record<string, string | boolean> = {};
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    for (const k of GARMENTS) {
      const v = layer[k];
      if (typeof v === 'boolean' && FLAGS.has(k)) out[k] = v;
      if (typeof v !== 'string') continue;
      if (COLOURS.has(k)) {
        const color = hex(v);
        if (color) out[k] = '#' + color;
      } else if (validStyle(k, v)) out[k] = v;
    }
  }
  return out;
}

/** A look's model address: the same look, the same address. */
export function characterUrl(look: CharacterLook): string {
  const out: string[] = [];
  for (const k of KEYS) {
    const v = look[k];
    if (v === undefined || v === PLAIN_LOOK[k]) continue;
    if (FLAGS.has(k)) {
      if (v) out.push(k);
    } else if (COLOURS.has(k)) {
      const h = hex(String(v));
      if (h && `#${h}` !== PLAIN_LOOK[k]) out.push(`${k}=${h}`);
    } else if (typeof v === 'string' && validStyle(k, v)) out.push(`${k}=${v}`);
  }
  return CHARACTER_SCHEME + out.join('&');
}

/** A model address's look (the plain look's where it's silent), or null if it isn't a character's. */
export function characterLook(url: string): Required<CharacterLook> | null {
  if (!url.startsWith(CHARACTER_SCHEME)) return null;
  const out = { ...PLAIN_LOOK } as Record<keyof CharacterLook, unknown>;
  const body = url.slice(CHARACTER_SCHEME.length);
  for (const part of body ? body.split('&') : []) {
    const [k, v] = part.split('=') as [keyof CharacterLook, string | undefined];
    if (!KEYS.includes(k)) continue;
    if (FLAGS.has(k)) out[k] = true;
    else if (COLOURS.has(k)) {
      const h = v && hex(v);
      if (h) out[k] = `#${h}`;
    } else if (v && validStyle(k, v)) out[k] = v;
  }
  return out as Required<CharacterLook>;
}
