import type { GameMeta, SharedDefinition, WorldLighting } from '@platform';
import { artDirection, type ArtFinish } from '../direction';
import { chart, islandMap, type ChartOptions, type SeaChart } from './chart';
import { coastalBlocks } from './paint';
import { buildHarborTown, townBuilders } from './town';
import { buildIslandSites, landmarkBuilders } from './landmarks';
import { sailboat } from './boat';

export { chart, islandMap, sea, nearestIsland, coastDistance, shoreRadius, type ChartOptions, type Island, type IslandKind, type SeaChart } from './chart';
export * from './provisions';
export * from './tides';
export { coastScenery, pennants } from './decor';
export { coastalBlocks } from './paint';
export { harborTown, coastHouse, coastLight, coastMarket } from './town';
export { coastPalm, seaStack, islandSites } from './landmarks';
export { embark, setSail, sailboat, sailingBoat, type Sail, type SailingState } from './boat';

export const coastBuilders = { ...townBuilders, ...landmarkBuilders };

export interface IslandOptions extends ChartOptions {
  /** Override individual builds without copying the town layout or the voyage trails. */
  builders?: Partial<typeof coastBuilders>;
  finish?: ArtFinish;
  lighting?: WorldLighting;
  time?: number;
  freezeTime?: boolean;
}

export function islandStructures(plan: SeaChart) {
  return buildStructures(plan);
}

function buildStructures(plan: SeaChart, overrides?: IslandOptions['builders']) {
  const builders = { ...coastBuilders, ...overrides };
  const { palm: coastPalm, stack: seaStack } = builders;
  const home = plan.islands[0];
  const at = (x: number, z: number, y = 65) => ({ x: x + home.x, y, z: z + home.z });
  const buildings = buildHarborTown(at(0, 0), builders);
  const palms = [
    coastPalm(at(-12, 12), -1, 10), coastPalm(at(16, 10), 1, 12), coastPalm(at(5, 6), -1, 8),
    coastPalm(at(-4, -3, 67), -1, 9), coastPalm(at(17, -1), 1, 11), coastPalm(at(-18, -3), -1, 9),
    coastPalm(at(-15, 15), -1, 6), coastPalm(at(-20, 8), -1, 7),
  ];
  return [
    ...buildings, ...palms, seaStack(at(-5, -17), 13, 4), seaStack(at(7, -18), 19, 5), seaStack(at(13, -15), 9, 4),
    ...plan.islands.slice(1).flatMap(i => buildIslandSites(i, builders)),
  ];
}

export function islandStart() {
  return { spawn: { x: 0.5, y: 65.08, z: 9.5 } };
}

/** A playable island world. Every part can be used independently, including in uploaded games. */
export function archipelago(meta: GameMeta, options: IslandOptions = {}) {
  const plan = chart(options);
  const finish = options.finish ?? 'Harbor';
  const style = artDirection(finish);
  const shared: SharedDefinition = {
    ...meta,
    blocks: coastalBlocks(finish),
    vehicles: { skiff: sailboat(plan) },
    world: {
      seed: plan.seed, terrain: 'map', map: () => islandMap(plan),
      structures: buildStructures(plan, options.builders),
      ...islandStart(),
      showcase: {
        eye: { x: -14, y: 72, z: 23 },
        target: { x: 0, y: 71.6, z: -6 },
        drift: 0.7,
        portrait: { eye: { x: -4, y: 68, z: 23 }, target: { x: 8, y: 68, z: -4 } },
      },
      time: options.time ?? 0.395, freezeTime: options.freezeTime,
      maxViewDistance: 9,
      lighting: { ...style.lighting, cloudCover: 0.29, water: '#127da4', shallows: '#24dccc', ...options.lighting },
    },
    hud: { hotbar: false, health: 'none', healthBars: false, theme: style.theme() },
    player: { hotbar: 'items', health: false, fallDamage: false, movement: { walk: 5, sprint: 7.6, jump: 1.38 } },
  };
  return { plan, shared };
}
export * from './compass';
