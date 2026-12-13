import type { Vec3 } from '@platform';
import { Micro, nearestIsland, type MicroModel } from '@platform/art';
import { palms, lights, lamps, village, markets, plan, cliffs, ruins } from '../shared';
import { bole, palm } from './palms';
import { lighthouse } from './light';
import { cottage } from './cottage';
import { quarters } from './quarters';
import { market, bunting } from './market';
import { finger, quay, ring, socket, tackle, stairs } from './pier';
import { skiff } from './skiff';
import { falls, flow, spray, stack, summit, spillway } from './cliffs';
import { banyan, boughs, canopy } from './grove';
import { arch } from './gate';
import { temple } from './temple';
import { court, signal, gem, vanes, millDial } from './signal';
import { ground } from './garden';
import { coffer, fruit, raft, timberBundle } from './salvage';
import { current, fish, float, gull } from './reef';

export type Recipe = (fine: boolean) => MicroModel;
export interface Design extends Vec3 {
  name: string;
  make: Recipe;
  yaw?: number;
  scale?: number;
  center?: number;
  range?: number;
  detail?: number;
  shadow?: boolean;
  motion?: 'sway' | 'bob' | 'fall';
}

export const props: Record<string, Recipe> = {
  rotor: vanes,
  bowl: () => signal(),
  lit: () => signal(true),
  sunstone: gem,
  chest: () => coffer(false),
  empty: () => coffer(true),
  logs: timberBundle,
  fruit,
  salvage: raft,
  gull,
  current,
  cork: float,
  reef: () => fish(false),
  deep: () => fish(true),
  'skiff/coral': () => skiff('coral'),
  'skiff/teal': () => skiff('teal'),
  'skiff/sun': () => skiff('sun'),
  'skiff/night': () => skiff('night'),
};

export function sceneryPlan() {
  const scene: Design[] = [];
  for (const a of ruins) {
    if (a.kind === 'arch') scene.push({ ...a, name: 'coral gate', make: arch, detail: 48, center: 6 });
    if (a.kind === 'temple') scene.push({ ...a, name: 'sun court', make: temple, detail: 55, center: 7 });
    if (a.kind === 'orchard') {
      scene.push({ ...a, name: 'banyan', make: banyan, detail: 45, center: 6 });
      for (const [i, [x, y, z, scale]] of boughs.entries()) {
        const variant = y < 10 ? 0 : y < 12.7 ? 1 : 2;
        scene.push({
          x: a.x + x,
          y: a.y + y,
          z: a.z + z,
          scale,
          yaw: (i * Math.PI) / 2,
          name: 'mango ' + variant,
          make: (f) => canopy(variant, f),
          detail: 46,
        });
      }
    }
  }
  for (const s of [-1, 1]) {
    const name = 'skiff/' + (s < 0 ? 'coral' : 'teal');
    scene.push({ x: 0.5 + s * 18.18, y: 63, z: 10.81, name, make: props[name], range: 78, yaw: -s * 0.153, motion: 'bob' });
  }
  for (const a of lights) scene.push({ ...a, name: 'harbour light', make: lighthouse, center: 11, detail: 58 });
  for (const a of cliffs) {
    const { height: h, radius: r, lava: hot } = a;
    const material = hot ? 'basalt' : 'reef';
    const island = nearestIsland(plan, a.x, a.z);
    scene.push(
      {
        ...a,
        name: material + r + '/' + h + '/' + island.index,
        make: (f) => stack(a, island, f),
        center: h * 0.5,
        detail: 38,
      },
      { ...a, x: a.x + 1, y: a.y + h, name: material + ' cap ' + r, make: (f) => summit(r, hot, f), detail: 39 },
    );
  }
  for (const i of plan.islands) {
    const x = i.x + 0.5,
      z = i.z + 0.5;
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        scene.push({
          x,
          y: 65,
          z,
          name: 'garden ' + [i.index, u, v].join('/'),
          make: (f) => ground(i, u, v, f),
          detail: 43,
          range: 68,
        });
      }
    if (i.kind === 'lagoon')
      scene.push(
        { x, y: 65, z: z - 8, name: 'spillway', make: spillway, center: 7, detail: 54 },
        { x, y: 65, z: z - 8, name: 'falls', make: falls, center: 7, detail: 56 },
        { x, y: 65, z: z - 8, name: 'spray', make: spray, center: 7, motion: 'fall', range: 54, shadow: false },
      );
    if (i.kind === 'caldera') scene.push({ x: x - 2, y: 65, z: z - 10, name: 'flow', make: flow, center: 7, detail: 54 });
    if (i.kind === 'mill') scene.push({ x, y: 65, z: z - 12.5, name: 'tide clock', make: millDial, range: 86, yaw: Math.PI });
  }
  for (const [i, a] of village.entries()) {
    scene.push({ ...a, name: 'cottage ' + i, make: (f) => cottage(a, f), center: 5, detail: 43 });
    for (const y of a.loft ? [0, 4] : [0]) {
      scene.push({ ...a, y: a.y + y, name: y ? 'loft' : 'study', make: () => quarters(!!y), range: 15, shadow: false });
    }
  }
  for (const a of markets)
    scene.push({ ...a, name: a.cool ? 'fish stall' : 'fruit stall', make: (f) => market(a.cool, f), center: 2, detail: 40 });
  scene.push(
    { x: 1, y: 68.75, z: 0.5, name: 'signal flags', make: () => bunting(7, 0.58, 9), range: 67 },
    { x: -0.26, y: 71.75, z: -8.5, name: 'low flags', make: () => bunting(7.66, 0.77, 9), range: 67 },
    { x: 1.41, y: 74.05, z: -18.31, yaw: 0.116, name: 'high flags', make: () => bunting(13.95, 1.05, 15), range: 67 },
    { x: 0.5, y: 65, z: -16.5, name: 'village steps', make: () => stairs(true), range: 52 },
    { x: 11.5, y: 65, z: -0.5, name: 'light steps', make: () => stairs(false), range: 52 },
  );
  for (const [i, p] of palms.entries()) {
    const { x, y, z, bend, height } = p;
    const seed = 1 + (i % 3);
    scene.push(
      {
        x,
        y,
        z,
        yaw: bend === 1 ? 0 : Math.PI,
        name: 'bole ' + height,
        make: (f) => bole(height, f),
        center: height / 2,
        detail: 35,
      },
      {
        x: x + 2 * bend,
        y: y + height,
        z,
        name: 'palm ' + seed,
        make: (f) => palm(seed, f),
        yaw: i * 2.4,
        detail: 42,
        scale: height < 8 ? 0.81 : height > 10 ? 1.06 : 1,
        motion: 'sway',
      },
    );
  }
  for (const at of lamps) {
    scene.push({ ...at, name: 'lantern', scale: 0.58, make: Micro.lantern, detail: 23, range: 66, shadow: false });
    if (at.pier) scene.push({ ...at, name: 'socket', make: socket, range: 53, shadow: false });
  }
  scene.push(
    { x: 0.5, y: 65, z: 5.5, name: 'jetty', make: () => finger(true), range: 74, shadow: false },
    { x: 0.5, y: 65, z: 0.5, name: 'quay', make: quay, range: 68, shadow: false },
    { x: -3.945, y: 64.21, z: 4.36, name: 'buoy', make: ring, range: 54 },
    { x: 8.46, y: 64.21, z: 4.4, name: 'buoy', make: ring, range: 54 },
  );
  for (const s of [-1, 1])
    scene.push(
      { x: 0.5 + s * 14, y: 65, z: 5.5, name: 'wharf ' + s, make: () => finger(false, s), range: 66, shadow: false },
      { x: 0.5 + s * 2.88, y: 64.21, z: 10.25, name: 'buoy', make: ring, range: 64, yaw: (s * Math.PI) / 2 },
      { x: 0.5 + s * 8.26, y: 65, z: 1.54, name: 'tackle', make: tackle, range: 54 },
      { x: 0.5 + s * 13.71, y: 65, z: 6.24, name: 'tackle', make: tackle, range: 54, yaw: s * 1.6 },
    );
  for (const i of plan.islands.slice(1))
    scene.push(
      { ...i.beacon, name: 'beacon', make: court, range: 67 },
      { ...i.landing, name: 'landing', make: () => finger(false), range: 60, shadow: false },
    );
  return scene;
}

export interface Task {
  index: number;
  far: boolean;
  skin?: string;
}
export function surface(plan: Design[], { index, far, skin }: Task) {
  if (skin) return { ...props[skin](true).mesh(), castShadow: true };
  const design = plan[index];
  return { ...design.make(!far).mesh(), castShadow: !far && design.shadow !== false };
}
