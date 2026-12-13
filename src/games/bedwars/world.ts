import type { Blueprint } from '@platform';
import layout, { type PlacedMap } from './layout.baked';

export type { PlacedMap, Lobby, Pad } from './layout.baked';

/** Every map, far apart in the one world. The first is where a new room's lobby is. */
export const MAPS: readonly PlacedMap[] = layout();

export const mapById = (id: string): PlacedMap | undefined => MAPS.find((m) => m.id === id);

/** Everything built: every map and its lobby. */
export const STRUCTURES: Blueprint[] = MAPS.flatMap((m) => [...m.blueprints, m.lobby.blueprint]);
