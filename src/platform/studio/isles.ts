import { chart, type IslandKind, type SeaChart } from '../art/coast/chart';
import type { CosmeticDef } from '../api/types';
import type { Box, Point, Project, Sources } from './project';
import {carryScene} from './prefabs';

export const landmarks = ['arch', 'grove', 'caldera', 'temple', 'mill', 'lagoon'] as const;
export interface IslandSettings {
  seed: number;
  home: string;
  guide: string;
  introduction: string;
  stops: { name?: string; kind?: Exclude<IslandKind, 'harbour'> }[];
  challenges: boolean;
  endurance: number;
  bounty: number;
}

export function islandSettings(value?: Partial<IslandSettings>): IslandSettings {
  const text = (v: unknown, length: number, fallback = '') => {
    if (v === undefined) return fallback;
    if (typeof v !== 'string' || v.length > length) throw Error('Expected text up to ' + length + ' characters.');
    return v.trim() || fallback;
  };
  const number = (v: number | undefined, max: number, fallback: number) => {
    if (v === undefined) return fallback;
    if (!Number.isInteger(v) || v < 0 || v > max) throw Error('Choose a whole number from 0 to ' + max + '.');
    return v;
  };
  if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) throw Error('Expected island settings.');
  const stops = value?.stops ?? [];
  if (!Array.isArray(stops) || stops.length > 16) throw Error('Choose up to 16 island stops.');
  if (value?.challenges !== undefined && typeof value.challenges !== 'boolean') throw Error('Expected challenges to be on or off.');
  return {
    seed: number(value?.seed, 2147483647, 8675),
    home: text(value?.home, 36, 'Sunwake Harbour'),
    guide: text(value?.guide, 32, 'Captain Sol'),
    introduction: text(value?.introduction, 440),
    stops: stops.map((stop) => {
      if (!stop || typeof stop !== 'object' || Array.isArray(stop)) throw Error('Expected a landmark and name for each island.');
      if (stop.kind !== undefined && !landmarks.includes(stop.kind)) throw Error('Choose an island landmark.');
      const name = text(stop.name, 36);
      return { ...(name ? { name } : {}), ...(stop.kind ? { kind: stop.kind } : {}) };
    }),
    challenges: value?.challenges ?? true,
    endurance: number(value?.endurance, 3600, 185),
    bounty: number(value?.bounty, 5000, 12),
  };
}

export function islandPlan(p: Pick<Project, 'islands' | 'count'>) {
  const { seed, home, stops } = islandSettings(p.islands);
  return chart({ seed, home, stops, count: p.count, currents: p.islands?.challenges });
}

/** Simple support surfaces for extra dynamic scene objects placed on the level
 * parts of the islands. Walking, sailing and the preview use the real terrain. */
export function islandLayout(plan: SeaChart) {
  const points: Point[] = [], boxes: Box[] = [];
  for (const i of plan.islands) {
    if (i.index) points.push([i.x, i.z]);
    const r = Math.floor(i.radius * 0.62);
    boxes.push([i.x - r, 64, i.z - r, 2 * r + 1, 1, 2 * r + 1, 'grass_block']);
    const extension = i.index ? i.radius + 2 : 31;
    boxes.push([i.x - 1, 64, i.z + r + 1, 3, 1, extension - r - 1, 'oak_planks']);
  }
  return { points, boxes };
}

export const islandFinish = (p: Pick<Project,'theme'>) => p.theme === 'midnight' ? 'Midnight' : p.theme === 'canyon' ? 'Ember' : 'Harbor';

export function islandSource(p: Project, wardrobe: unknown[], reward: CosmeticDef, time: number, mount: (code: string) => string, talking=false, achievement?: string): Sources {
  const { seed, home, stops, ...rules } = islandSettings(p.islands);
  const map = {
    seed, home, count: p.count, stops: stops.slice(0, p.count), currents: rules.challenges,
    finish: islandFinish(p),
    time: p.theme === 'meadow' ? 0.395 : time,
    freezeTime: p.theme !== 'meadow',
  };
  const json = (v: unknown) => JSON.stringify(v, null, 2);
  return {
    'meta.ts': `import { defineMeta, sailingControls } from '@platform';

export default defineMeta({
  id: ${json(p.id)},
  title: ${json(p.title)},
  tagline: 'Sail together, salvage the sunstones and light every beacon.',
  tags: ['Exploration', 'Co-op', 'Sailing'],
  ...sailingControls,${talking?`
  controls: [...(sailingControls.controls??[]), ['G','Talk']],
  gamepad: {...sailingControls.gamepad, Left:['KeyG','Talk']},
  touch: {...sailingControls.touch, Left:['KeyG','Talk']},`:''}
  instances: true,
  accent: '#ffce68',
  wardrobe: ${json(wardrobe).replace(/\n/g, '\n  ')},
  achievements: {
    angler: { title: 'Fisher', description: 'Land a fish' },
    relight: { title: 'Beacon keeper', description: 'Light a beacon' },
    finish: ${achievement ?? "{ title: 'Full circle', description: 'Help restore every beacon', reward: 'badge' }"},
  },
  cosmetics: { badge: ${JSON.stringify(reward)} },
});
`,
    'shared.ts': `import { archipelago } from '@platform/art';
import meta from './meta';

// Landmarks and objectives use the same reproducible coordinates on every screen.
export const { plan, shared } = archipelago(meta, ${json(map)});
`,
    'server.ts': `import { defineServer } from '@platform';
import { voyage } from '@platform/kits';
import { plan, shared } from './shared';

${mount(`// Set endurance to 0 to turn hunger off. The crew shares all quest progress.
let state = { expedition: voyage(plan, shared, ${json(rules)}) };

export default defineServer(shared, {
  autoStart: true,
  setup(game) { state.expedition.setup?.(game); },
  start(game) {
    state.expedition.start?.(game);
  },
  /*! @live-begin */
  update(game, dt) {
    state.expedition.update?.(game, dt);
    // Edit here to add live rules while the crew is playing.
  },
  /*! @live-end */
  live(previous) { if (previous) state = previous as typeof state; return state; },
});
`)}`,
    'client.ts': `import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds, voyageHud } from '@platform/client/kits';
import { coastScenery } from '@platform/art';
import { shared, plan } from './shared';

export default defineClient(shared, {
  scenery: coastScenery(plan),
  kits: [...sounds.standard(), ...firstPerson.standard(), figures.humanoid(), voyageHud(plan)],
});
`,
  };
}

export type IslandPatch = Partial<IslandSettings> & { count?: number; moveObjects?: boolean };

/** One patch path for the visual editor and MCP. Objects are world space by
 * default. Opt in to translating existing onshore pieces with their old island. */
export function changeIslands(p: Project, patch: IslandPatch): Project {
  const count = patch.count ?? p.count;
  if (p.template !== 'isles' || !Number.isInteger(count) || count < 1 || count > 16) throw Error('An island voyage needs 1 to 16 destinations.');
  if (patch.stops && patch.stops.length > count) throw Error('Increase count to include every stop.');
  const islands = islandSettings({ ...p.islands, ...patch });
  const next = { ...p, count, islands };
  if (patch.moveObjects && p.scene.length) {
    const before = islandPlan(p), after = islandPlan(next);
    return carryScene(next,o => {
      const i = before.islands.find(i => Math.hypot(o.x - i.x, o.z - i.z) <= i.radius + 2);
      if (!i?.index) return o;
      const dest = after.islands[i.index];
      if (!dest) throw Error('Move ' + o.id + ' off ' + i.name + ' before removing that island.');
      return { ...o, x: o.x - i.x + dest.x, z: o.z - i.z + dest.z };
    });
  }
  return next;
}
