/** Client-visible discovery data. A rating has no public author. */
export interface GameRating {
  game: string;
  up: number;
  total: number;
}
export interface Discovery {
  account?: string;
  saved: string[];
  votes: [string, number][];
  eligible: string[];
  ratings: GameRating[];
}

export const ratingSeconds = 15;
export const publicVotes = 3;
export const emptyDiscovery = (): Discovery => ({ saved: [], votes: [], eligible: [], ratings: [] });
export function ratingLabel(r?: GameRating) {
  return r && r.total >= publicVotes ? Math.round(100 * r.up / r.total) + '% liked' : '';
}
