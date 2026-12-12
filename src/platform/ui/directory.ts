import type { GameMeta } from '../api/types';

type Listing = Pick<GameMeta, 'id' | 'title' | 'tagline' | 'tags' | 'accent' | 'cover'> & { by?: string[] };

// Older uploads have no tags. Only strings from an upload belong in the label and the search index.
export const tags = (g: Listing) => Array.isArray(g.tags) ? g.tags.filter((tag) => typeof tag === 'string') : [];
const fold = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Each word may match a different field. "coop", "co-op" and "Co op" all find co-op games. */
export function matchesGame(game: Listing, query: string): boolean {
  if (!query.trim()) return true;
  const fields = [game.title, game.id, game.tagline, ...tags(game), ...(game.by ?? [])].map((s) => fold(s ?? ''));
  return query.trim().split(/\s+/).every((word) => {
    const key = fold(word);
    return fields.some((field) => field.includes(key));
  });
}
