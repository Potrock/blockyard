import type { GameDefinition } from '@platform';

/**
 * Production games in launcher order. The main server needs the whole catalog.
 * A fresh room should only evaluate its own game, especially large generated maps.
 */
const loaders = new Map<string, () => Promise<{ default: GameDefinition }>>([
  ['skyship', () => import('./skyship/server')],
  ['blockjam', () => import('./blockjam/server')],
  ['bedwars', () => import('./bedwars/server')],
  ['heart-hunt', () => import('./heart-hunt/server')],
  ['golf', () => import('./golf/server')],
  ['callofblocky', () => import('./callofblocky/server')],
  ['blockfront', () => import('./blockfront/server')],
  ['blockice', () => import('./blockice/server')],
  ['arena', () => import('./arena/server')],
  ['starfighter', () => import('./starfighter/server')],
  ['obby', () => import('./obby/server')],
  ['sandbox', () => import('./sandbox/server')],
  ['sunwake', () => import('./sunwake/server')],
]);

export async function loadRoom(id: string): Promise<GameDefinition | undefined> {
  const load = loaders.get(id);
  if (!load) return;
  const game = (await load()).default;
  if (game.id !== id) throw new Error(`Room '${id}' loaded the definition for '${game.id}'`);
  return game;
}

export function loadCatalog(): Promise<GameDefinition[]> {
  return Promise.all(Array.from(loaders.keys(), async (id) => (await loadRoom(id))!));
}
