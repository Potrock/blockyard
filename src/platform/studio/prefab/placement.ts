import type { SceneObject } from '../../api/scene';

type Point = Pick<SceneObject, 'x' | 'y' | 'z'>;
type Area = Point & { radius: number };
export type Surface = { obstacles: Area[]; ground: (point: Point) => number };
const clamp = (v: number) => Math.max(-256, Math.min(256, v));
function clearance(o: SceneObject) {
  const family = o.asset.split(' ')[0];
  // This is a placement hint. A user can still freely overlap objects or build in the air.
  const size = ['Guide', 'Keeper', 'Courier', 'Lamp', 'Beacon', 'Sign', 'Crystal'].includes(family)
    ? 0.55
    : ['Cottage', 'Gate', 'Tower', 'Bridge', 'Stall', 'Arch'].includes(family)
      ? 1.35
      : 0.9;
  return size * o.scale;
}

/** Compare nearby locations, measuring support and clearance per child. No
 * scene queries or placement search run in gameplay. Prefer a supported copy
 * with one copy's worth of room over a pile at a fixed world coordinate. */
export function placement(anchor: Point, local: SceneObject[], scene: SceneObject[], surface?: Surface) {
  const obstacles: Area[] = [...(surface?.obstacles ?? []), ...scene.map((o) => ({ ...o, radius: clearance(o) }))];
  const parts = local.map((o) => ({ ...o, radius: clearance(o) }));
  let best = anchor,
    cost = Infinity;
  const sample = (dx: number, dz: number) => {
    const x = clamp(anchor.x + dx),
      z = clamp(anchor.z + dz);
    const level = surface?.ground({ x, z, y: anchor.y + 3 }) ?? anchor.y;
    const y = Number.isFinite(level) ? level : anchor.y;
    let score = Math.hypot(dx, dz) * 0.25 + Math.abs(y - anchor.y);
    if (!Number.isFinite(level)) score += 7;
    for (const p of parts) {
      if (score >= cost) return;
      const u = x + p.x,
        v = z + p.z;
      if (Math.abs(u) > 256 || Math.abs(v) > 256 || y + p.y < 0 || y + p.y > 240) return;
      if (surface) {
        // Look above head height too. A clear floor under a low canopy
        // would otherwise score as highly as an open patch of level ground.
        const ground = surface.ground({ x: u, y: y + 7, z: v });
        score += Number.isFinite(ground) ? Math.min(8, Math.abs(ground - y)) * 6 : 80;
        if (p.radius >= 0.7) {
          const edge = p.radius * 0.76;
          for (const [du, dv] of [
            [edge, 0],
            [-edge, 0],
            [0, edge],
            [0, -edge],
          ]) {
            const support = surface.ground({ x: u + du, y: y + 7, z: v + dv });
            score += Number.isFinite(support) ? Math.min(4, Math.abs(support - y)) * 2 : 9;
            if (score >= cost) return;
          }
        }
      }
      for (const o of obstacles) {
        const r = p.radius + o.radius;
        const a = Math.abs(o.x - u),
          b = Math.abs(o.z - v);
        if (a >= r || b >= r || Math.abs(y + p.y - o.y) > 3) continue;
        const depth = r - Math.sqrt(a * a + b * b);
        if (depth > 0) score += depth * 10 + 1;
      }
    }
    if (score < cost) {
      cost = score;
      best = { x, y, z };
    }
  };
  sample(0, 0);
  if (cost > 0)
    for (let ring = 1; ring <= 10; ring++) {
      if (ring * 0.375 >= cost) break;
      for (let i = -ring; i < ring; i++) {
        sample(-1.5 * ring, i * 1.5);
        sample(1.5 * ring, -i * 1.5);
        sample(-i * 1.5, -1.5 * ring);
        sample(i * 1.5, 1.5 * ring);
      }
    }
  return best;
}
