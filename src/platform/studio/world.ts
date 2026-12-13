import type { Project, Sources } from './project';
import { carryScene } from './prefabs';
import { readLandscape, inside, type LandEdit, type Landscape } from '../art/landscape/settings';
import { editLandscape, landscapeGround } from '../art/landscape/plan';
import { landscapeHeight, type LandTheme } from '../art/landscape';

export interface WorldPatch extends LandEdit {
  theme?: LandTheme;
  /** Keep grounded scene objects at their original height above the new surface. */
  follow?: boolean;
}

export function changeWorld(p: Project, patch: WorldPatch): Project {
  if (p.template !== 'world') throw Error('Choose the Open world template to edit terrain.');
  const { theme = p.theme, follow = true, ...edit } = patch;
  if (!['meadow', 'canyon', 'midnight'].includes(theme)) throw Error('Choose meadow, canyon or midnight.');
  const original = readLandscape(p.landscape);
  const landscape = editLandscape(original, edit);
  return { ...(follow ? reposition(p,original,landscape) : p), landscape, theme };
}

function reposition(p: Project, original: Landscape, next: Landscape) {
  if (!p.scene.length) return p;
  const before = landscapeGround(original),
    after = landscapeGround(next);
  return carryScene(p,(o) => {
    if (!inside(Math.floor(o.x), Math.floor(o.z))) return o;
    const delta = landscapeHeight(after, o.x, o.z) - landscapeHeight(before, o.x, o.z);
    return delta ? { ...o, y: o.y + delta } : o;
  });
}

export function worldPatch(p: Project): WorldPatch | undefined {
  if (p.template !== 'world') return;
  const s = readLandscape(p.landscape);
  return { ...s, backdrop: s.backdrop ?? 'open', theme: p.theme, changes: s.changes ?? null, sites: s.sites ?? null, follow: false };
}

/** Generated source stays small. The editable brush results replace only shared.ts.
 * User scripting in the live loop and custom game controls live separately. */
export function worldSource(p: Project, meta: string, driving: boolean, mount: (source: string) => string, story = false): Sources {
  const settings = readLandscape(p.landscape);
  const picker = p.alternatives.length > 0;
  const controls = [
    ...(settings.build ? ["['Left / right click', 'Remove or place a block']", "['E', 'Block picker']"] : []),
    ...(settings.fly ? ["['Space twice', 'Toggle flight']"] : []),
  ];
  const touch = settings.build
    ? ["X: ['KeyE', 'Blocks']", ...(!picker ? ['Up: null'] : []), ...(driving ? ["Y: ['KeyF', 'Drive']", "Down: ['KeyR', 'Reset']"] : [])]
    : [
        'X: null',
        'Y: null',
        'LB: null',
        'RB: null',
        'Down: null',
        ...(!picker ? ['Up: null'] : []),
        ...(driving ? ["RT: ['KeyF', 'Drive']", "LT: ['KeyR', 'Reset']"] : ['LT: null', 'RT: null']),
      ];
  const metadata = meta
    .replace("['Ctrl', 'Sprint']", () => ["['Ctrl', 'Sprint']", ...controls].join(', '))
    .replace('  instances: true,', () =>
      touch.length ? '  touch: { ' + touch.join(', ') + ' },\n  instances: true,' : '  instances: true,',
    );
  return {
    'meta.ts': metadata,
    'shared.ts': `import { defineShared } from '@platform';
import { landscapePlan, landscapeWorld } from '@platform/art';
import meta from './meta';

// Sculpt in Studio or edit the settings here. Each changed row contains
// [x, z, length, ground height, surface, plant cover].
export const plan = landscapePlan(${JSON.stringify(settings)}, '${p.theme}');
export const shared = defineShared(landscapeWorld(meta, plan));
`,
    'server.ts': mount(`import { defineServer } from '@platform';
${picker ? "import { outfitPicker } from '@platform/kits';\n" : ''}import { plan, shared } from './shared';

let state = {${picker ? ' picker: null as ReturnType<typeof outfitPicker> | null ' : ''}};

export default defineServer(shared, {
  setup(game) {
    ${picker ? 'state.picker = outfitPicker(game, shared' + (story ? ', { showOnJoin: false }' : '') + ');\n    ' : ''}// Persistent records, personal outfits and room state are available to your game.
  },
  start(game) {
    game.hud.banner(shared.title, shared.tagline);${story ? '' : `
    game.clock.every(1, () => {
      for (const p of game.players) if (p.alive && !p.achieved('finish') &&
        Math.hypot(p.position.x-plan.spawn.x, p.position.z-plan.spawn.z) >= 32) p.achieve('finish');
    });`}
  },
  /*! @live-begin */
  update(game) {
    ${picker ? 'state.picker?.update();\n    ' : ''}// Add live rules here. Use game.players and game.store for shared progress.
  },
  /*! @live-end */
  live(previous) { if (previous) state = previous as typeof state; return state; },
});
`),
    'client.ts': `import { defineClient } from '@platform/client';
import { figures, firstPerson, sounds, roverView, landscapeView } from '@platform/client/kits';
import { plan, shared } from './shared';

export default defineClient(shared, {
  kits: [
    ...sounds.standard(),
    ...firstPerson.standard(),
    figures.humanoid(),
    landscapeView(plan),
    roverView('course.remote','KeyF'),
  ],
});
`,
  };
}
