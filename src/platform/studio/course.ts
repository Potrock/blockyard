import type { Project, Sources } from './project';
import { coursePlan } from '../art/courses/plan';
import type { CoursePatch } from '../art/courses/options';

/** Apply a partial authoring edit. Null restores the corresponding default.
 * A count edit selects the new generated layout unless it supplies the actual points. */
export function changeCourse(p: Project, patch: CoursePatch): Project {
  if (p.template === 'isles' || p.template === 'world' || p.courseVersion !== 2) throw Error('Choose a new hunt, jumps, sprint or rover project.');
  const prev = p.course;
  const count = patch.count ?? patch.points?.length ?? p.count;
  const theme = patch.theme ?? p.theme;
  const next = coursePlan(p.template, count, theme, {
    time: patch.time === null ? undefined : (patch.time ?? prev?.time),
    scenery: patch.scenery ?? prev?.scenery,
    palette: patch.palette === null ? undefined : (patch.palette ?? prev?.palette),
    points: patch.points === null ? undefined : (patch.points ?? (count === p.count ? prev?.points : undefined)),
  });
  return { ...p, theme, count, course: Object.keys(next.options).length ? next.options : undefined };
}

export function coursePatch(p: Project): CoursePatch | undefined {
  if (p.template === 'isles' || p.template === 'world' || p.courseVersion !== 2) return;
  return {
    count: p.count,
    theme: p.theme,
    time: p.course?.time ?? null,
    palette: p.course?.palette ?? null,
    points: p.course?.points ?? null,
    scenery: p.course?.scenery ?? 'full',
  };
}

/** Keep local authoring, portable ZIPs and the MCP editor on one set of defaults. */
export function courseSource(p: Project, meta: string, time: number, driving: boolean, mount: (source: string) => string): Sources {
  const picker = p.alternatives.length > 0;
  const hunt = p.template === 'hunt';
  const goal = hunt ? 'Hearts' : p.template === 'sprint' ? 'Gates' : p.template === 'jumps' ? 'Landings' : 'Pads';
  const touch = [
    'X: null',
    'Y: null',
    'LB: null',
    'RB: null',
    'Down: null',
    ...(!picker ? ['Up: null'] : []),
    ...(driving ? ["RT: ['KeyE', 'Drive']", "LT: ['KeyR', 'Reset']"] : ['LT: null', 'RT: null']),
  ];
  return {
    'meta.ts': meta.replace('  instances: true,', '  touch: { ' + touch.join(', ') + ' },\n  instances: true,'),
    'shared.ts': `import { defineShared } from '@platform';
import { coursePlan, courseWorld } from '@platform/art';
import meta from './meta';

// Edit the route here. The game, the scenery and the rigid bodies read the same plan.
export const plan = coursePlan('${p.template}', ${p.count}, '${p.theme}'${p.course ? ', ' + JSON.stringify(p.course, null, 2) : ''});
export const shared = defineShared(courseWorld(meta, plan, ${time}));
`,
    'server.ts': mount(`import { defineServer } from '@platform';
import { courseRun${picker ? ', outfitPicker' : ''} } from '@platform/kits';
import { plan, shared } from './shared';

let state = { run: courseRun(plan)${picker ? ', picker: null as ReturnType<typeof outfitPicker> | null' : ''} };

export default defineServer(shared, {
  setup(game) {
    ${picker ? 'state.picker = outfitPicker(game, shared);\n    ' : ''}state.run.setup(game);
  },
  start(game) {
    state.run.start(game);
    game.hud.banner(shared.title, shared.tagline);
  },
  /*! @live-begin */
  update(game) {
    ${picker ? 'state.picker?.update();\n    ' : ''}state.run.update(game, '${goal}');
    // Add live rules here. The same runner and scene survive compatible edits.
  },
  /*! @live-end */
  live(previous) { if (previous) state = previous as typeof state; return state; },
});
`),
    'client.ts': `${hunt ? "import { HeldModels } from '@platform';\nimport { collectible } from '@platform/art';\n" : ''}import { defineClient } from '@platform/client';
import { courseView, courseHud, figures, firstPerson, sounds, roverView } from '@platform/client/kits';
import { plan, shared } from './shared';
${hunt ? "\nconst heart = HeldModels.painted(collectible('heart'));\n" : ''}
export default defineClient(shared, {
  kits: [
    ...sounds.standard(),
    ...firstPerson.standard(${hunt ? '{ reward: { model: heart } }' : ''}),
    figures.humanoid(),
    courseView(plan),
    courseHud(plan),
    roverView(),
  ],${
    hunt
      ? `
  setup(client) {
    client.items.look('token', { icon: 'heart', hold: { model: heart } });
  },`
      : ''
  }
});
`,
  };
}
