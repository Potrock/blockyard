import type { DatabaseSync } from 'node:sqlite';
import { publicVotes, type Discovery, type GameRating } from '../discovery';
import { PREVIEW_ID } from '../package/link';
import type { GameLibrary } from './library';
import type { Stats } from './stats';

interface Catalog {
  builtIn?: readonly { id: string }[];
  library?: GameLibrary;
  stats?: Stats;
}

/** Each account has one editable vote and an independent private list of saved games. */
export class DiscoverGames {
  private scores?: GameRating[];
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS game_choices (
      account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      game TEXT NOT NULL,
      saved INTEGER NOT NULL DEFAULT 0,
      rating INTEGER NOT NULL DEFAULT 0 CHECK(rating IN (-1,0,1)),
      PRIMARY KEY(account,game)
    );
    CREATE INDEX IF NOT EXISTS by_game_rating ON game_choices(game,rating) WHERE rating<>0;`);
  }

  private visible(w: Catalog, game: string) {
    if (PREVIEW_ID.test(game)) return false;
    const r = w.library?.record(game);
    return r ? !!(r.current && (r.listed || r.home === 'approved') && !w.library!.broken(game))
      : !!w.builtIn?.some((d) => d.id === game);
  }

  ratings(w: Catalog) {
    this.scores ??= this.db.prepare(`SELECT game, SUM(rating=1) AS up, COUNT(*) AS total FROM game_choices
      WHERE rating<>0 GROUP BY game HAVING COUNT(*)>=? ORDER BY game`).all(publicVotes) as unknown as GameRating[];
    return this.scores.filter((s) => this.visible(w, s.game));
  }

  private eligible(account: string, w: Catalog) {
    return (w.stats?.played(account) ?? []).filter((game) => this.visible(w, game) && !w.library?.record(game)?.owners.includes(account));
  }

  view(account: string, w: Catalog): Discovery {
    const saved: string[] = [], votes: [string, number][] = [];
    for (const row of this.db.prepare('SELECT game, saved, rating FROM game_choices WHERE account=? ORDER BY saved DESC, rowid DESC').all(account)) {
      const game = String(row.game);
      if (!this.visible(w, game)) continue;
      if (row.saved) saved.push(game);
      if (row.rating) votes.push([game, Number(row.rating)]);
    }
    return { account, saved, votes, eligible: this.eligible(account, w), ratings: this.ratings(w) };
  }

  choose(account: string, w: Catalog, game: string, choice: { save: boolean } | { vote: number }) {
    if (!this.visible(w, game)) throw Error('Only listed games can be saved and rated.');
    if ('save' in choice) {
      this.db.prepare(`INSERT INTO game_choices (account,game,saved) VALUES (?,?,?)
        ON CONFLICT(account,game) DO UPDATE SET saved=excluded.saved`).run(account, game, choice.save ? Date.now() : 0);
    } else {
      if (choice.vote && !this.eligible(account, w).includes(game)) throw Error('Rate a game you have played recently. Creators can’t rate their own games.');
      this.db.prepare(`INSERT INTO game_choices (account,game,rating) VALUES (?,?,?)
        ON CONFLICT(account,game) DO UPDATE SET rating=excluded.rating`).run(account, game, choice.vote);
      this.scores = undefined;
    }
    this.db.prepare('DELETE FROM game_choices WHERE account=? AND game=? AND saved=0 AND rating=0').run(account, game);
    return this.view(account, w);
  }

  removeGame(game: string) {
    this.db.prepare('DELETE FROM game_choices WHERE game=?').run(game);
    this.scores = undefined;
  }

  interest(game: string) {
    const result = this.db.prepare(`SELECT count(*) FILTER(WHERE saved>0) AS saved,
      count(*) FILTER(WHERE rating<>0) AS ratings, count(*) FILTER(WHERE rating=1) AS up
      FROM game_choices WHERE game=?`).get(game)!;
    const ratings = Number(result.ratings);
    return { saved: Number(result.saved), ratings, up: ratings >= publicVotes ? Number(result.up) : null };
  }

  forget(account: string) {
    this.db.prepare('DELETE FROM game_choices WHERE account=?').run(account);
    this.scores = undefined;
  }
}
