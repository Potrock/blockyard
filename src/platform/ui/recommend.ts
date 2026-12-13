import { tags } from './directory';
import type { Discovery } from '../discovery';
import type { Played } from './recent';

type Item = { id: string; title: string; tags?: string[] };

/** Rank only the games already on the shelf. A guest's history never leaves
 * the browser. Return the strongest matching reason with each selection. */
export function recommendations<T extends Item>(
  games: T[], recent: Played[], d: Discovery, players?: ReadonlyMap<string, number> | null, most = 12,
) {
  const seen = new Set([...recent.map((p) => p.id), ...d.eligible]);
  const saved = new Set(d.saved), votes = new Map(d.votes);
  const ratings = new Map(d.ratings.map((g) => [g.game, g]));
  const preferences = new Map<string, number>();
  const normalized = (s: string) => s.trim().toLowerCase();
  for (const game of games) {
    const vote = votes.get(game.id);
    const weight = vote === -1 ? -3 : (vote === 1 ? 4 : 0) + (saved.has(game.id) ? 3 : 0) + Number(seen.has(game.id));
    if (!weight) continue;
    for (const tag of new Set(tags(game).map(normalized))) preferences.set(tag, (preferences.get(tag) ?? 0) + weight);
  }
  const candidates = games.filter((g) => !saved.has(g.id) && !votes.has(g.id)).map((game, index) => {
    const audience = players?.get(game.id) ?? 0;
    const rating = ratings.get(game.id);
    // A few votes don't outweigh a long history of good reviews.
    const sentiment = rating ? (2 * rating.up - rating.total) / (rating.total + 8) : 0;
    const interests = tags(game).map((t) => ({ tag: t, weight: preferences.get(normalized(t)) ?? 0 }))
      .sort((a, b) => b.weight - a.weight);
    const best = interests[0];
    const overlap = interests.reduce((sum, t, i) => sum + Math.min(8, Math.max(-5, t.weight)) / (1 + i), 0);
    const score = overlap + Math.min(3, Math.log2(audience + 1)) + 4 * sentiment + (seen.has(game.id) ? -6 : 0);
    const reason = best?.weight > 0 ? 'More ' + best.tag :
      audience ? 'Playing now' : sentiment > .2 ? 'Player favorite' : seen.has(game.id) ? 'Play again' : '';
    return { game, score, reason, index, genre: normalized(best?.tag ?? '') };
  });
  // Interleave close matches so a popular genre doesn't monopolize the first screen.
  const result: { game: T; reason: string }[] = [];
  while (result.length < most && candidates.length) {
    candidates.sort((a, b) => b.score - a.score || a.index - b.index);
    const first = candidates.shift()!;
    result.push({ game: first.game, reason: first.reason });
    for (const c of candidates) if (first.genre && c.genre === first.genre) c.score -= 2;
  }
  return result;
}
