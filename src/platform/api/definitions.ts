import type { GameDefinition, GameMeta, ServerDefinition, SharedDefinition } from './types';

/**
 * A whole game in one object: its shared definition and its rules together. For tests and small
 * games run only by a server (headless). A game in `src/games` is split instead: `defineMeta`,
 * `defineShared`, `defineServer`, and `defineClient` (`@platform/client`) for each player's screen.
 */
export function defineGame(def: GameDefinition): GameDefinition {
  return def;
}

/** Keep the launcher side of the public API independent of the game runtime. */
export function defineMeta(meta: GameMeta): GameMeta {
  return meta;
}

/** What the server and every screen both read (`shared.ts`): see `SharedDefinition`. */
export function defineShared(def: SharedDefinition): SharedDefinition {
  return def;
}

/** The game as its server runs it (`server.ts`): the shared definition with its rules. */
export function defineServer(shared: SharedDefinition, rules: ServerDefinition): GameDefinition {
  return { ...shared, ...rules };
}
