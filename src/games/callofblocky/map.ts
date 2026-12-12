import { HIJACKED } from './maps/hijacked';
import { JACKRABBIT } from './maps/jackrabbit';
import { KAHUNA } from './maps/kahuna';
import { NUKEBLOCK } from './maps/nukeblock';
import { PIER } from './maps/pier';
import { RUST } from './maps/rust';
import type { MapSpec } from './maps/kit';

export type { MapSpec, Site, SpawnPoint } from './maps/kit';

/**
 * Call of Blocky's maps, all built into the one world, far apart: Jackrabbit Lane at the middle,
 * Big Kahuna Burger 512 blocks east of it, Hijacked's yacht at sea 512 blocks west, the
 * Nukeblock test town 512 blocks south, Rust's oil yard 512 blocks north and Neon Pier to the southeast. The world's view
 * is held to ten chunks (`maxViewDistance`), so only the map being played is ever loaded and
 * drawn; a match on another map moves everyone there (its spawns, its bounds for the bots'
 * walking grid, its hotspots). The first is the home page's, and the one a new room starts on.
 */
export const MAPS: readonly MapSpec[] = [JACKRABBIT, KAHUNA, HIJACKED, NUKEBLOCK, RUST, PIER];

export const mapById = (id: string): MapSpec | undefined => MAPS.find((m) => m.id === id);

/** What the maps share: the world's seed and starting time of day, the ground they stand on, everything built. */
export const WORLD = {
  seed: 300,
  /** Late afternoon going gold. */
  time: JACKRABBIT.time,
  freezeTime: true,
  lighting: { sunlight: '#ffe5c3', skylight: '#d6ebff', haze: .83, cloudCover: .28, water: '#0a4f78', shallows: '#20c5c1' },
  // The ground is deep enough for Jackrabbit Lane's storm drain. Keep the distant arenas out of view.
  terrain: 'void' as const,
  ground: { y: JACKRABBIT.floorY - 1, top: 'grass_block', fill: 'dirt', depth: 10 },
  maxViewDistance: 10,
  structures: MAPS.flatMap((m) => m.structures),
  terraform: MAPS.flatMap((m) => m.terraform),
};

for (const m of MAPS) if (m.floorY !== JACKRABBIT.floorY) throw new Error(`map ${m.id}: every map stands at y ${JACKRABBIT.floorY}`);
