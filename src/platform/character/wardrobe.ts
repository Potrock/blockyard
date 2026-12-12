import type { GameMeta } from '../api/types';
import { uniformOver, type Uniform } from './look';

export interface Outfit {
  name: string;
  uniform: Uniform;
}

/** Build a try-on list from catalog data only. A preview never loads the game's code or grants items. */
export function outfits(game: Pick<GameMeta, 'uniform' | 'wardrobe'>): Outfit[] {
  const list: Outfit[] = [];
  const base = uniformOver(game.uniform);
  if (Array.isArray(game.wardrobe)) {
    for (const entry of game.wardrobe.slice(0, 32)) {
      if (typeof entry?.name !== 'string' || !entry.name.trim()) continue;
      const pieces = uniformOver(entry.uniform);
      if (entry.uniform && typeof entry.uniform === 'object' && !Array.isArray(entry.uniform))
        list.push({ name: entry.name.trim().slice(0, 64), uniform: { ...base, ...pieces } });
    }
  }
  if (!list.length && Object.keys(base).length) list.push({ name: 'Game uniform', uniform: base });
  return list;
}
