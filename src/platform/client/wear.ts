import type { GameMeta } from '../api/types';
import { cosmeticCatalog } from '../cosmetics';
import { GAME_ID, packagePath, type PackageEntry } from '../package/link';

/**
 * Cosmetics travel even when their game isn't on this page's shelf. Resolve the owning game's
 * metadata once, without loading its code or exposing its listing to the directory.
 */
export class WearCatalog {
  readonly items = cosmeticCatalog([]);
  private known = new Set<string>();
  private pending = new Map<string, Promise<void>>();

  constructor(
    games: readonly GameMeta[],
    private load: (id: string) => Promise<GameMeta | null>,
  ) {
    this.add(games);
  }

  add(games: readonly GameMeta[]) {
    for (const g of games) this.known.add(g.id);
    for (const [key, value] of cosmeticCatalog(games)) this.items.set(key, value);
  }

  /** Called as each player is drawn. A newly resolved item appears on the next frame. */
  get(key: string) {
    const value = this.items.get(key);
    if (!value) void this.resolve(key);
    return value;
  }

  /** The Locker can wait for all the items the signed-in player owns. */
  async include(keys: readonly string[]) {
    await Promise.all(keys.map((key) => this.resolve(key)));
  }

  private resolve(key: string) {
    const split = key.indexOf(':');
    if (split < 1) return;
    const game = key.slice(0, split);
    if (this.known.has(game) || game === 'blockyard' || !GAME_ID.test(game)) return;
    const waiting = this.pending.get(game);
    if (waiting) return waiting;
    const request = this.load(game)
      .then((meta) => {
        if (meta?.id === game && !this.known.has(game)) this.add([meta]);
      })
      .catch(() => {
        // A game can be taken down. Never block a match on an accessory.
      })
      .finally(() => {
        this.pending.delete(game);
        this.known.add(game);
      });
    this.pending.set(game, request);
    return request;
  }
}

export async function cosmeticGame(origin: string, id: string) {
  const response = await fetch(origin + packagePath.entry(id), { credentials: 'omit' });
  if (!response.ok) return null;
  const entry = (await response.json()) as PackageEntry;
  return entry.id === id && entry.meta ? { ...entry.meta, id } : null;
}
