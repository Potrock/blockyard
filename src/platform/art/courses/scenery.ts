import { balloon, lantern, sails, tree, windmill, axleHeight } from '../micro';
import type { MicroModel } from '../micro/model';
import { courseColors } from './paint';
import { heartGate, garland, border, pavilion } from './garden';
import { cloud, outcrop, crystals, step, spire } from './sky';
import { gantry, flag, crashBarrier, tribune, floodlights } from './race';
import type { CoursePlan } from './plan';

export interface CourseProp {
  /** Copies with the same name reuse their mesh. Names are local to this scene. */
  name: string;
  make: () => MicroModel;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  motion?: 'bob' | 'turn';
  /** Backdrops can be omitted while editing the playable area. */
  backdrop: boolean;
  shadow: boolean;
}

/** A starter kit for games using their own routes or architecture. Use the same
 * constructors as Studio for a single landmark, or replace any of them with your own. */
export const courseBuilders = {
  balloon,
  lantern,
  sails,
  tree,
  windmill,
  heartGate,
  garland,
  border,
  pavilion,
  cloud,
  outcrop,
  crystals,
  step,
  spire,
  gantry,
  flag,
  crashBarrier,
  tribune,
  floodlights,
};

/** Non-solid dressing. All inputs and outputs are ordinary local game data.
 * Override a builder to change one design across a whole route. */
export function courseScenery(plan: CoursePlan, builders: Partial<typeof courseBuilders> = {}) {
  if (plan.options.scenery === 'none') return [];
  const b = { ...courseBuilders, ...builders };
  const p = courseColors(plan);
  const { kind, points, theme } = plan;
  const items: CourseProp[] = [];
  const hunt = kind === 'hunt',
    rover = kind === 'rover',
    jumping = kind === 'jumps';
  const q = Math.PI / 2;
  let backdrop = false;
  // The anchor of a course tile is its centre. All models use ground-level pivots.
  function place(name: string, make: CourseProp['make'], x: number, z: number, y = 0, yaw = 0, scale = 1, motion?: CourseProp['motion']) {
    items.push({ name, make, x: x + 0.5, y: y + 70, z: z + 0.5, scale, yaw, motion, backdrop, shadow: !backdrop });
  }
  const mill = (x: number, z: number, y: number, yaw: number, scale: number) => {
    place('mill', b.windmill, x, z, y, yaw, scale);
    place('vanes', b.sails, x, z, y + axleHeight * scale, yaw, scale, 'turn');
  };
  const rock = (x: number, z: number, y: number, scale: number) => {
    place('island', () => b.outcrop(p, theme === 'midnight' ? 'sky' : theme === 'canyon' ? 'sun' : 'wood'), x, z, y, 0, scale);
  };
  if (hunt) {
    place('arbour', () => b.heartGate(p), 0, -8);
    for (const s of [-1, 1]) {
      for (const z of [0, -16]) {
        const season = theme === 'canyon' ? 'maple' : theme === 'midnight' ? 'pine' : z === 0 ? 'spring' : 'blossom';
        place(season, () => b.tree(season, false), 8 * s, z, 0, z === 0 ? s * 0.36 : s * 2.4, z === 0 ? 1.77 : 2.14);
        place('flowers', () => b.border(p), 6.4 * s, z, 0, s * 0.47);
        place('flowers', () => b.border(p), 8.42 * s, z === 0 ? -1.89 : -14.14, 0, q);
      }
      for (const a of [-1, 1]) {
        place('flowers', () => b.border(p), 9 * s, -8 + 2.75 * a, 0, s * q, 0.94);
        place('flowers', () => b.border(p), 2.75 * s, -8 + 9 * a, 0, q * 2, 0.92);
        place('lamp', b.lantern, 9 * s, -8 + 5 * a, 0, q * s, 0.83);
        place('lamp', b.lantern, 5 * s, -8 + 9 * a, 0, 0, 0.87);
        place('flowers', () => b.border(p), 2.36 * s, -8 + a * 0.7, 0, 0, 0.52);
      }
      place('lamps', () => b.garland(p), 5 * s, -8, 3.4, 0, 1);
      place('lamp', b.lantern, 8 * s, -8, 0, 0, 1.26);
    }
  } else if (rover) {
    for (const s of [-1, 1]) {
      for (const a of [-9, -3, 3, 9]) {
        place('barrier', () => b.crashBarrier(p), a, -8 + 12 * s, 0, s > 0 ? 2 * q : 0);
        place('barrier', () => b.crashBarrier(p), 12 * s, -8 + a, 0, -s * q);
      }
      for (const a of [-1, 1]) {
        place('lamps', () => b.floodlights(p), 11.98 * s, -8 + a * 11.98, 0.98, -s * q * 0.5 + (a > 0 ? 2 * q : 0));
        for (const j of [3, 7]) {
          place('flag', () => b.flag(p), 12 * s, -8 + a * j, 1.04, s * q, 0.96);
          place('flag', () => b.flag(p), j * s, -8 + a * 12, 1.04, 0, 0.96);
        }
      }
    }
  } else {
    if (jumping) place('launch', () => b.step(p, true), 0, 0);
    for (const s of [-1, 1]) place('lamp', b.lantern, s * 2, 1.93, 0, 0, 0.93);
    for (const [i, [x, z]] of points.entries()) {
      const finish = i === points.length - 1;
      if (jumping) place(finish ? 'launch' : 'ledge', () => b.step(p, finish), x, z);
      if (!jumping || finish) place(finish ? 'finish' : 'gantry', () => b.gantry(p, finish, jumping), x, z);
      if (!jumping) {
        const from = i ? points[i - 1][0] : 0;
        const side = i % 2 ? -1 : 1;
        const edge = side < 0 ? Math.min(from, x) - 3 : Math.max(from, x) + 3;
        place('flag', () => b.flag(p), edge, z + 3, 0, side === 1 ? -0.5 : 2 * q + 0.5, 0.87);
      }
    }
  }
  if (plan.options.scenery === 'course') return items;
  backdrop = true;
  if (hunt) {
    for (const s of [-1, 1]) {
      const y = s === 1 ? -0.72 : -1.23;
      rock(s * 12, -24, y, 2);
      if (s === 1) mill(s * 12, -24, y, -0.53, 1.8);
      else place('cottage', () => b.pavilion(p), s * 12, -24, y, 0.41, 1.38);
      rock(s * 17, -5, -1.5, 1.63);
      place('cottage', () => b.pavilion(p), s * 17, -5, -1.5, -s * q, 1.05);
      rock(9 * s, 9, -0.44, 1.5);
      place('far orchard', () => b.tree('spring', false), 9 * s, 9, -0.44, 0, 2.23);
    }
    rock(0, -36, -3, 2.28);
    place('cottage', () => b.pavilion(p), 0, -36, -3, 0, 2);
  } else if (rover) {
    for (const s of [-1, 1]) {
      for (const a of [-5, 5]) {
        place('stand', () => b.tribune(p), s * 15, -8 + a, -0.64, -s * q);
        rock(s * 15, -8 + a, -0.64, 1.53);
      }
      for (const k of [0, 1]) {
        const x = (k === 1 ? 7 : 0) * s;
        if (!k && s < 0) continue;
        const z = k === 1 ? -27 : -30;
        rock(x, z, 1 + k * 3, 1.85);
        place('flags', () => b.flag(p), x, z, 1 + k * 3, 0.11, 1.6);
      }
      place('lamps', () => b.floodlights(p), 7.3 * s, -23, -1.1, -0.23 * s, 1.47);
      rock(s * 23, -27, 5, 2.97);
      rock(s * 22, 5, 3.4, 2.48);
      rock(s * 8, 11, -1.4, 2);
      place('workshop', () => b.pavilion(p), s * 8, 11, -1.4, Math.PI, 1.42);
    }
    rock(0, -24, -1.22, 2.35);
  } else {
    const end = points[points.length - 1][1];
    for (let i = 0, z = -8; z > end - 15; z -= 12, ++i) {
      const s = i % 2 === 0 ? -1 : 1;
      const x = s * (jumping ? 10 : 14);
      const y = i % 3 === 0 ? -3 : -1;
      rock(x, z, y, 1.18);
      if (jumping) {
        place('spire', () => b.spire(p), x, z, y, -s * 0.43, i % 3 === 0 ? 0.88 : 0.74);
        place('shards', () => b.crystals(p), x - 2 * s, z + 2, y, 0, 1.04);
      } else if (i % 3 === 0) mill(x, z, y, -s * 0.83, 1.48);
      else {
        place('stand', () => b.tribune(p), x, z, y, -s * q * 0.78, 0.9);
        place('lamps', () => b.floodlights(p), x - 3 * s, z + 3, y, -s * q * 0.78, 1.08);
      }
      const fx = -s * (jumping ? 13 : 16),
        fz = z - 4;
      rock(fx, fz, -4, 1.54);
      if (jumping) place('shards', () => b.crystals(p), fx, fz, -4, 0.45, 1.93);
      else place('balloon', () => b.balloon('ember', false), fx, fz, -2, 0, 1.21, 'bob');
      rock(-s * 26, z - 13, 3, 3);
      for (const k of [-1, 1]) place('cloud', b.cloud, k * 10, z, -16, k * 0.27, 1.4, 'bob');
    }
    rock(0, end - 22, -3, 2.35);
    if (jumping) place('spire', () => b.spire(p), 0, end - 22, -3, 0, 1.77);
    else mill(0, end - 22, -3, -0.1, 2.18);
  }
  for (const s of [-1, 1]) {
    place(
      'balloon/sky',
      () => b.balloon(theme === 'midnight' ? 'indigo' : 'lagoon', false),
      s * 18,
      s > 0 ? -20 : -32,
      s > 0 ? 5 : 9,
      0.37 * s,
      s > 0 ? 1.25 : 1.83,
      'bob',
    );
    if (hunt || rover) {
      rock(s * 31, -38, 1.43, 3);
      place('cloud', b.cloud, s * 24, -34, -9, 0.2, 1.64, 'bob');
    }
  }
  return items;
}
