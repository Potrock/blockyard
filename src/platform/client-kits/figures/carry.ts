import { handMotion } from '@platform/client';
import { Euler, Quat, Vec3 } from '@platform/client/math';

// The wrist points down local -Y. Turn it forward, palm up to offer a
// parcel or inward to grasp a vertical handle. The opposite hand mirrors
// yaw and roll without reflecting the artwork.
function wrist(side: number, open: boolean) {
  // Closed fingers curl around local Y. Keep this axis upright so the
  // handle passes through the fist and the knuckles stay in front of it.
  if (!open) return new Quat().setFromEuler(new Euler(0, -side * 0.27, 0));
  return new Quat()
    .setFromEuler(new Euler(-Math.PI / 2, -side * 0.2, 0, 'YXZ'))
    .multiply(new Quat().setFromEuler(new Euler(0, (side * Math.PI) / 2, 0)));
}
const left = [wrist(1, false), wrist(1, true)],
  right = [wrist(-1, false), wrist(-1, true)];
export function carryTurn(isLeft: boolean, open: boolean) {
  return (isLeft ? left : right)[open ? 1 : 0];
}

/** A socket is scaled to 49 cm of arm reach. Both solved wrists must
 * produce the same prop origin even for a broad or slim player. */
const palmOffset = (sign: number) => new Vec3(-sign * 0.061, -0.123, 0);
const padL = palmOffset(1).applyQuaternion(carryTurn(true, true));
const padR = palmOffset(-1).applyQuaternion(carryTurn(false, true));
const origin = new Vec3(0, -0.14, 0.49);

function toParcel(out: Vec3, left: boolean, span?: number) {
  const x = handMotion.palmSpacing(span);
  return out.set(left ? -x : x, 0, handMotion.palmDepth).add(left ? padL : padR);
}

export function parcelOrigin(left: boolean, span?: number) {
  return toParcel(new Vec3(), left, span).applyQuaternion(carryTurn(left, true).clone().invert());
}

export function parcelWrist(out: Vec3, left: boolean, span?: number) {
  return toParcel(out, left, span).negate().add(origin).divideScalar(0.49);
}
