import type { GameDefinition } from '@platform';
import { loadCatalog } from './rooms';

/** Main thread and tests only. A room worker looks up one game directly in rooms.ts. */
export const games = await loadCatalog();

/**
 * Development-only games (a development server hosts them when named; the headless tests use
 * them): the art previews, the model gallery, the movement lab, High Noon and Laser Tag (the item-kit litmus), and the
 * built-in Siege Night (the community's upload, siege-night-ops, is the one played), and
 * Blockilization's source (its upload is the one played). Whether a server
 * offers them is its own decision.
 */
export async function devGames(): Promise<GameDefinition[]> {
  const loaded = await Promise.all([
    import('./starfighter/previews/shipyard.server'),
    import('./starfighter/previews/drydock.server'),
    import('./bedwars/previews/map.server'),
    import('./bedwars/previews/art.server'),
    import('./gallery/server'),
    import('./callofblocky/previews/map.server'),
    import('./callofblocky/previews/guns.server'),
    import('./blockfront/previews/arsenal.server'),
    import('./blockfront/previews/map.server'),
    import('./moves/server'),
    import('./highnoon/server'),
    import('./lasertag/server'),
    import('./siege/server'),
    import('./blockilization/server'),
  ]);
  return loaded.map((m) => m.default);
}
