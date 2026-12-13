import { deepStrictEqual, throws } from 'node:assert';
import { defineServer } from '@platform';
import { coursePlan, courseScenery, courseWorld, courseTime, MicroModel, type CourseKind, type CourseProgress } from '@platform/art';
import { courseRun } from '@platform/kits';
import { archive, readArchive, sources, starter, layout, restore } from '../../src/platform/studio/project';
import { changeCourse, coursePatch } from '../../src/platform/studio/course';
import { courseColors, coursePoints } from '@platform/art';
import { check, launch } from './_harness';

const meta = {
  id: 'testcourse',
  title: 'Course',
  achievements: { finish: { title: 'Finish', description: 'Finish a course' } },
};

/** Steer a real body at the centres of the pads. Jump at take-off, brake by releasing
 * the stick. No teleporting to checkpoints or moving through the air by script. */
function play(kind: Exclude<CourseKind, 'rover'>) {
  const plan = coursePlan(kind, 16);
  const run = courseRun(plan);
  const def = defineServer(courseWorld(meta, plan), { setup: run.setup, start: run.start, update: (game) => run.update(game, kind) });
  const h = launch(def, { wire: false });
  try {
    const me = h.me.api;
    h.run(1);
    check(me.pitch === def.world?.spawnPitch, 'starting camera pitch');
    const status = () =>
      h.calls.flatMap((c) => c.args.filter((a): a is CourseProgress => !!a && typeof a === 'object' && 'goal' in a && a.goal === kind));
    const first = status()[0];
    check(
      first && first.count === 0 && first.elapsed === null && status().length === 1,
      'join without triggering a pickup or starting the timer',
    );
    let i = 0;
    h.run(36, {
      until: () => me.achieved('finish'),
      pilot: () => {
        const p = me.position;
        check(p.y > 69, 'no falls on ' + kind + ' at ' + i);
        while (i < plan.points.length && me.onGround && Math.hypot(plan.points[i][0] + 0.5 - p.x, plan.points[i][1] + 0.5 - p.z) < 0.94)
          i++;
        if (i === plan.points.length) return {};
        const [x, z] = plan.points[i];
        const down = ['KeyW', 'ControlLeft'];
        if (kind === 'jumps' && me.onGround && h.ctx.world.getBlock(Math.floor(p.x), 69, Math.floor(p.z)) === 0) down.push('Space');
        return { down, yaw: Math.atan2(p.x - x - 0.5, p.z - z - 0.5) };
      },
    });
    check(me.achieved('finish') && h.find('hud', 'screen').length === 1, 'reachable ' + kind + ' course');
    const last = status().at(-1);
    check(last?.count === 16 && last.won && last.elapsed && last.elapsed > 6, 'all objectives and a real elapsed time');
    check(status().length < 40, 'clock updates stay off the network');
    h.ctx.restart();
    h.run(0.7);
    const next = status().at(-1);
    check(next && next.count === 0 && !next.won && next.best === last.elapsed && next.elapsed === null, 'best time survives a restart');
    if (kind === 'hunt') {
      const at = { x: me.position.x, y: me.position.y, z: me.position.z - 2 };
      const narrow = h.ctx.items.spawnPickup('token', at, { reach: 1.55, delay: 0 });
      const standard = h.ctx.items.spawnPickup('token', at, { delay: 0 });
      h.run(0.5);
      check(narrow.alive && !standard.alive, 'pickup reach independent per item');
    }
  } finally {
    h.host.dispose();
  }
}

export default async function courses() {
  const base = starter('jumps');
  const points = [0, 2, 2, 0, -2, -1].map((x, i) => ({ x, z: -(i + 1) * 5 }));
  const edited = changeCourse(base, { points, theme: 'canyon', time: 0, scenery: 'none', palette: { ink: '#A010BD' } });
  const custom = coursePlan('jumps', 6, 'canyon', edited.course);
  check(!base.course && edited.count === 6 && !!edited.course?.points && courseColors(custom).ink === 0xa010bd, 'designer works on a copy');
  check(courseWorld(meta, custom, 0.48).world!.time === 0 && !courseScenery(custom).length, 'midnight and bare tiles');
  check(
    courseScenery(changeScenery('course')).every((p) => !p.backdrop) && courseScenery(changeScenery('full')).some((p) => p.backdrop),
    'scenery levels',
  );
  function changeScenery(scenery: 'course' | 'full') {
    return coursePlan('jumps', 6, 'canyon', { ...edited.course, scenery });
  }
  deepStrictEqual(coursePoints(custom.points), points);
  const unpacked = await readArchive(await archive(edited));
  deepStrictEqual(unpacked.course, edited.course);
  deepStrictEqual(sources(unpacked), sources(edited));
  deepStrictEqual(changeCourse(base, coursePatch(edited)!), edited);
  check(!changeCourse(edited, { count: 8 }).course?.points, 'reset route when changing count');
  check(!changeCourse(edited, { palette: null, time: null, points: null, scenery: 'full' }).course, 'remove all overrides');
  throws(() => changeCourse(edited, { points: [{ x: 3, z: -5 }, ...points.slice(1)] }), /within 2 lanes/);
  throws(() => changeCourse(edited, { points: [{ x: 0, z: -7 }, ...points.slice(1)] }), /row/);
  throws(() => changeCourse(edited, { time: -0.01 }), /time/);
  throws(() => changeCourse(edited, { palette: { ink: 'white' } }), /hex/);
  throws(() => changeCourse(edited, { count: 8, points }), /objective/);
  throws(() => changeCourse(starter('hunt'), { points: [{ x: 2, z: -8 }, ...points.slice(1)] }), /overlaps/);
  throws(() => changeCourse(starter('rover'), { points: [points[0], ...points] }), /too close/);
  throws(() => changeCourse({ ...base, courseVersion: undefined }, { points }), /new hunt/);
  throws(() => changeCourse(starter('isles'), { points }), /new hunt/);
  check(courseTime(59.999) === '1:00.00' && courseTime(0.01) === '0:00.01', 'clock rounds at minute boundaries');
  for (const kind of ['hunt', 'rover', 'sprint', 'jumps'] as const) {
    const p = starter(kind);
    const old = restore({ ...p, courseVersion: undefined })!;
    const unpacked = await readArchive(await archive(old));
    check(!unpacked.courseVersion && sources(unpacked)['shared.ts'].includes('new Blueprint('), 'preserve older source ' + kind);
    deepStrictEqual(sources(old), sources(unpacked));
    for (const theme of ['meadow', 'midnight', 'canyon'] as const)
      for (let count = 4; count <= 16; count++) {
        const plan = coursePlan(kind, count, theme);
        deepStrictEqual(coursePlan(kind, count, theme, { points: coursePoints(plan.points) }).boxes, plan.boxes);
        deepStrictEqual(layout({ ...p, theme, count }), plan);
        const world = courseWorld(meta, plan),
          blocks = world.blocks!;
        check(
          plan.boxes.every(
            ([x, y, z, w, h, d, b]) => blocks[b] && x >= -16 && y >= 64 && z >= -104 && x + w <= 17 && y + h <= 80 && z + d <= 8,
          ),
          'all tiles resolvable and in bounds',
        );
        if (kind === 'hunt')
          check(
            plan.points.every(([x, z]) => Math.hypot(x, z) > 2),
            'spawn is clear',
          );
        if (count !== 8) continue;
        const seen = new Map<string, number>();
        let triangles = 0;
        for (const prop of courseScenery(plan)) {
          if (!seen.has(prop.name)) {
            const data = prop.make();
            const mesh = MicroModel.restore(data.snapshot()).mesh();
            if (theme === p.theme) deepStrictEqual(mesh, data.mesh());
            seen.set(prop.name, mesh.indices.length / 3);
          }
          triangles += seen.get(prop.name)!;
        }
        check(triangles < 260000 && seen.size <= 17, kind + ' scenery within budget');
      }
  }
  for (const kind of ['jumps', 'sprint', 'hunt'] as const) play(kind);
  console.log('  Four routes · 156 playable layouts · transferred meshes · 16-objective runs, records and restart');
}
