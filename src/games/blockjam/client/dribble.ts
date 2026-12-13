import type { Quat, Vec3 } from '@platform/client/math';
import { BALL_RADIUS, FLOOR } from '../court';

/** A symmetric free bounce between palm contacts. Phase is in radians, with
 * the hand at 0 and 2π and one floor contact at π. */
export function dribbleHeight(phase: number) {
  const t = ((phase / Math.PI + 1) % 2) - 1;
  return 1 - t * t;
}

/** In figure space the right shoulder is at negative X. During free flight
 * stay outside the stride. For the catch follow the actual posed palm,
 * including its vertical motion, without moving that joint's input vector. */
export function dribblePosition(out: Vec3, phase: number, feet: Vec3, turn: Quat, palm: Vec3 | null) {
  const h = dribbleHeight(phase);
  const floor = FLOOR + BALL_RADIUS;
  out.set(-0.44, 0, 0.49).applyQuaternion(turn).add(feet);
  let peak = feet.y + 0.9;
  if (palm) {
    const u = Math.max(0, Math.min(1, (h - 0.47) / 0.46));
    const follow = u * u * (3 - 2 * u);
    out.x += (palm.x - out.x) * follow;
    out.z += (palm.z - out.z) * follow;
    peak += (palm.y - BALL_RADIUS - 0.045 - peak) * follow;
  }
  out.y = floor + Math.max(0, peak - floor) * h;
  return out;
}
