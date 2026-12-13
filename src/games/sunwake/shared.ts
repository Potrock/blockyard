import type { Blueprint, Vec3, VehicleDefinition } from '@platform';
import { archipelago, coastBuilders as build, islandMap, type SailingState } from '@platform/art';
import meta from './meta';
import { conceal, finish } from './surfaces';

export type Facade = NonNullable<Parameters<typeof build.house>[1]>;
export const village: (Vec3 & Facade)[] = [];
export const palms: (Vec3 & { height: number; bend: number })[] = [];
export const cliffs: (Vec3 & { height: number; radius: number; lava: boolean })[] = [];
export const markets: (Vec3 & { cool: boolean })[] = [];
export const lights: Vec3[] = [];
export const lamps: (Vec3 & { pier: boolean })[] = [];
export const ruins: (Vec3 & { kind: 'temple' | 'orchard' | 'arch' })[] = [];

const middle = ({ x, y, z }: Vec3) => ({ x: x + 0.5, y, z: z + 0.5 });

// Record the exact sites while the original builders lay out the collision cells.
// Only the client imports the high resolution geometry.
function landmark(kind: 'arch' | 'temple' | 'orchard', at: Vec3) {
  ruins.push({ ...middle(at), kind });
  return conceal(build[kind](at));
}

export const { plan, shared } = archipelago(meta, {
  seed: 8675,
  count: 6,
  lighting: { sunlight: '#fff0d8', skylight: '#d4e9fc', cloudCover: 0.21, haze: 0.95, water: '#096695', shallows: '#24dad2' },
  builders: {
    palm(at, bend = 1, height = 9) {
      palms.push({ ...middle(at), height, bend });
      return conceal(build.palm(at, bend, height));
    },
    stack(at, height = 12, radius = 4, lava = false) {
      cliffs.push({ ...middle(at), height, radius, lava });
      return conceal(build.stack(at, height, radius, lava));
    },
    light(at) {
      lights.push(middle(at));
      return conceal(build.light(at));
    },
    house(at, options = {}) {
      village.push({ ...middle(at), ...options });
      const top = at.y + (options.loft ? 7 : 3);
      // Keep the walkable interior, ceilings and all four walls, including their lighting.
      return conceal(
        build.house(at, options),
        (x, y, z, b) => y > top || z > at.z || Math.abs(x - at.x) === 4 || z < at.z - 6 || b === 'shutter',
      );
    },
    market(at, cool = false) {
      markets.push({ ...middle(at), cool });
      return conceal(build.market(at, cool));
    },
    arch: (at) => landmark('arch', at),
    temple: (at) => landmark('temple', at),
    orchard: (at) => landmark('orchard', at),
  },
});

shared.blocks = finish(shared.blocks!);
// Look past the last pair of lamps at launch, then settle directly astern.
// This affects only the view. The pilot's heading and inputs never change.
const vessel: VehicleDefinition<SailingState> = shared.vehicles!.skiff;
const chase = vessel.camera!;
const launch = plan.islands[0].launch;
vessel.camera = (s, cam, dt, world) => {
  const clearance = Math.max(0, 1 - Math.hypot(s.x - launch.x, s.z - launch.z) / 12);
  const amount = clearance * clearance * (3 - 2 * clearance) * Math.max(0, -Math.cos(s.yaw));
  chase(amount ? { ...s, look: s.look + 0.396 * amount, tilt: s.tilt + 0.054 * amount } : s, cam, dt, world);
};
const world = shared.world!;
world.map = () => {
  const map = islandMap(plan);
  for (const zone of map.palette) zone.scatter = [];
  return map;
};
world.showcase = {
  eye: { x: -23, y: 76, z: 31 },
  target: { x: 0, y: 73.4, z: -7 },
  drift: 0.7,
  portrait: { eye: { x: -6, y: 72.8, z: 29 }, target: { x: 4, y: 72.8, z: -4 } },
};

// The pier posts, waterfall and hot spring are part of the terrain blueprints.
// Give the new lights and cascades the same footprints and emitted light.
for (const bp of world.structures as Blueprint[]) {
  conceal(bp, (x, y, z, b) => {
    if (b === 'bell') {
      lamps.push({ ...middle({ x, y, z }), pier: bp.get(x, y - 1, z) === 'pillar' });
      return true;
    }
    return b === 'sea_glass' || b === 'spray' || b === 'lagoon_gem' || b === 'sunset_crystal' || b === 'hibiscus';
  });
}
