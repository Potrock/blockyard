import { backpack, blueKnit, headphones, redCap } from './character/accessories';
import { fitsProp } from './character/prop';
import type { CosmeticDef, CosmeticSlot, GameMeta } from './api/types';

/**
 * Cosmetics across the platform: the platform's own (anyone signed in can wear them) and every
 * game's (`GameMeta.cosmetics`, given in play), by their ids everywhere: `blockyard:cap`,
 * `callofblocky:gold_fedora`. The server checks what's worn against it; every screen draws from it.
 */
export interface Cosmetic extends CosmeticDef {
  id: string;
  /** Whose it is: a game's id, or null (the platform's). */
  game: string | null;
  /** Anyone signed in has it. */
  free: boolean;
}

/** The platform's own: free for everyone signed in. */
export const PLATFORM_COSMETICS: Record<string, CosmeticDef> = {
  cap: {
    name: 'Red Cap',
    slot: 'hat',
    how: 'Yours to wear',
    model: redCap(),
  },
  beanie: {
    name: 'Beanie',
    slot: 'hat',
    how: 'Yours to wear',
    model: blueKnit(),
  },
  headphones: {
    name: 'Headphones',
    slot: 'hat',
    hair: 'keep',
    how: 'Yours to wear',
    model: headphones(),
  },
  backpack: {
    name: 'Backpack',
    slot: 'back',
    how: 'Yours to wear',
    model: backpack(),
  },
  tag_sky: { name: 'Sky Name Tag', slot: 'tag', color: '#7cc8ff', how: 'Yours to wear' },
  tag_mint: { name: 'Mint Name Tag', slot: 'tag', color: '#7ff0b8', how: 'Yours to wear' },
  tag_rose: { name: 'Rose Name Tag', slot: 'tag', color: '#ff8fb8', how: 'Yours to wear' },
  tag_sun: { name: 'Sunshine Name Tag', slot: 'tag', color: '#ffd76a', how: 'Yours to wear' },
};

// An uploaded game's artwork can appear on every screen, even in unrelated games.
function drawable(def: CosmeticDef): boolean {
  if (typeof def?.name !== 'string' || (def.how !== undefined && typeof def.how !== 'string')) return false;
  if (def.slot === 'title') return typeof def.text === 'string';
  if (def.slot === 'tag') return typeof def.color === 'string' && !/[;{}]/.test(def.color);
  if (def.slot !== 'hat' && def.slot !== 'back') return false;
  return fitsProp(def.model);
}

/** Every cosmetic on the platform, by id: the platform's and each game's. */
export function cosmeticCatalog(games: readonly Pick<GameMeta, 'id' | 'cosmetics'>[]): Map<string, Cosmetic> {
  const out = new Map<string, Cosmetic>();
  for (const [id, def] of Object.entries(PLATFORM_COSMETICS)) out.set(`blockyard:${id}`, { ...def, id: `blockyard:${id}`, game: null, free: true });
  for (const g of games) {
    for (const [id, def] of Object.entries(g.cosmetics ?? {})) if (drawable(def)) out.set(`${g.id}:${id}`, { ...def, id: `${g.id}:${id}`, game: g.id, free: false });
  }
  return out;
}

/** The slots a game shows (`GameMeta.cosmeticSlots`; all by default). */
export function shownSlots(meta: Pick<GameMeta, 'cosmeticSlots'>): Set<CosmeticSlot> {
  return new Set(meta.cosmeticSlots ?? ['hat', 'back', 'title', 'tag']);
}

/**
 * What someone may wear of `wear`: things they own (or free ones) that exist, one per slot (the
 * last of each wins).
 */
export function wearable(wear: readonly string[], owned: ReadonlySet<string>, catalog: ReadonlyMap<string, Cosmetic>): string[] {
  const bySlot = new Map<CosmeticSlot, string>();
  for (const id of wear) {
    const c = catalog.get(id);
    if (c && (c.free || owned.has(id))) bySlot.set(c.slot, id);
  }
  return [...bySlot.values()];
}
