import type { Vec3 } from '@platform';
import { Micro, type MicroModel } from '@platform/art';
import { course } from '../course';
import { flights, isles } from '../scenery';
import { deck, pennant, verge } from './deck';
import { checkpoint, landings, magma, sign } from './landings';
import { finish, garden, lighthouse } from './islands';

/** Each distinct sculpture is cooked once. The worker and screen share these recipes. */
export interface Exhibit extends Vec3 {
  name: string;
  make: () => MicroModel;
  scale?: number;
  yaw?: number;
  range?: number;
  focus?: number;
  distant?: () => MicroModel;
  rotor?: boolean;
  castShadow?: boolean;
}

export function exhibits() {
  const all: Exhibit[] = [];
  const start = course.stages[0].spawn;
  const east = -Math.PI / 2;
  all.push({ name: 'flight deck', ...start, yaw: east, make: deck, range: 76, castShadow: false });
  for (const s of [-1, 1]) {
    const at = { x: start.x + 4, y: start.y, z: start.z + s * 4 };
    all.push(
      { name: 'lantern', ...at, make: Micro.lantern, distant: () => Micro.lantern(false) },
      { name: 'pennant', ...at, yaw: s * east, make: pennant },
      { name: 'verge ' + s, ...start, yaw: east, make: () => verge(s), range: 48 },
    );
  }
  for (const { x, y, z, color } of flights) {
    const silk = ({ coral: 'harbor', honey: 'ember', lagoon: 'lagoon', orchid: 'indigo' } as const)[color];
    all.push({
      x: x + 0.5,
      y,
      z: z + 0.5,
      yaw: east,
      scale: 2.5,
      focus: 11,
      name: 'balloon ' + silk,
      make: () => Micro.balloon(silk),
      distant: () => Micro.balloon(silk, false),
    });
  }
  for (const { x, y, z, r, top } of isles) {
    const at = { x: x + 0.5, y: y + 1, z: z + 0.5, yaw: east };
    all.push({
      ...at,
      yaw: 0,
      name: (top === 'mill' ? 'mill garden ' : 'grove ') + r,
      make: () => garden(r, top !== 'mill'),
      distant: () => garden(r, top !== 'mill', false),
      range: 68,
      castShadow: false,
    });
    if (top === 'mill') {
      const scale = 2.05;
      all.push(
        { name: 'mill', ...at, focus: scale * Micro.axleHeight, scale, make: Micro.windmill },
        { name: 'sails', ...at, y: at.y + scale * Micro.axleHeight, scale, make: Micro.sails, rotor: true },
      );
    } else {
      const scale = Math.min(2.8, r * 0.51);
      all.push({
        ...at,
        yaw: z % 2 === 0 ? east : 0,
        scale,
        focus: scale * 2.4,
        name: 'tree ' + top,
        make: () => Micro.tree(top),
        distant: () => Micro.tree(top, false),
      });
    }
  }
  for (const [i, stage] of course.stages.entries()) {
    if (i > 0) {
      all.push(
        { ...stage.spawn, yaw: stage.yaw, name: 'checkpoint', make: checkpoint, range: 58, castShadow: false },
        { ...stage.spawn, yaw: course.stages[i - 1].yaw, name: 'sign ' + i, make: () => sign(i), range: 42, castShadow: false },
      );
    }
    if (course.landings.some((p) => p.stage === i))
      all.push({
        ...stage.spawn,
        name: 'landings ' + i,
        make: () => landings(i),
        range: 66,
        castShadow: false,
      });
  }
  const spiral = course.stages[7].spawn;
  all.push({ ...course.stages[3].spawn, name: 'lava seams', make: magma, castShadow: false, range: 68 });
  all.push({ ...spiral, z: spiral.z + 9, name: 'lighthouse', make: lighthouse });
  const goal = course.finish;
  all.push({ ...goal, yaw: course.finishYaw, name: 'finish', make: finish, castShadow: false });
  for (const i of [-5, 5])
    for (const j of [-5, 5]) all.push({ name: 'lantern', x: goal.x + i, y: goal.y + 1, z: goal.z + j, make: Micro.lantern, distant: () => Micro.lantern(false) });
  return all;
}
