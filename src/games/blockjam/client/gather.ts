import type { FigureRig } from '@platform/client';
import { figures } from '@platform/client/kits';
import { Mat4, Quat, Vec3 } from '@platform/client/math';
import { BALL_RADIUS } from '../court';
import type { Baller } from './state';

const lookUp = new Quat().setFromAxisAngle(new Vec3(1, 0, 0), -0.28);
const shoulders = new Vec3();
const frame = new Quat();
const local = new Vec3();
const normal = new Vec3();
const along = new Vec3();
const across = new Vec3();
const thumb = new Vec3();
const finishAxis = new Vec3(1, 0, -0.12);
const pole = new Vec3();
const contact = new Vec3();
const basis = new Mat4();
const hand = new Quat();
const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** Place the pad of the hand on the sphere. Let the fingers cup inward
 * from the tangent instead of bending the wrist away from the elbow. */
function cup(rig: FigureRig, ball: Vec3, side: 'R' | 'L', single = false, swing = 0) {
  const s = side === 'R' ? -1 : 1;
  normal.normalize();
  contact
    .copy(normal)
    .multiplyScalar(BALL_RADIUS + 0.048)
    .applyQuaternion(frame)
    .add(ball);
  if (single) across.set(1, along.y, along.z).lerp(finishAxis, swing).normalize();
  else across.set(1, 0, s * 0.1).normalize();
  along.addScaledVector(across, -along.dot(across)).normalize().negate();
  thumb.crossVectors(across, along);
  hand.setFromRotationMatrix(basis.makeBasis(across, along, thumb)).premultiply(frame);
  pole.set(s * (single ? 0.22 : 0.9), -1, -0.03).applyQuaternion(frame);
  figures.placeHand(rig, side, contact, hand, pole);
  rig.fingers?.(side, 0.79);
}

/** The ball moves in the chest frame, even through a spin or flip. The
 * shoulders, elbows and wrists follow it, independent of the viewing angle. */
export function gatherBall(rig: FigureRig, b: Baller, out: Vec3) {
  const j = rig.joints;
  j.neck.quaternion.copy(rig.rest.neck.quaternion).multiply(lookUp);
  j.head.quaternion.copy(rig.rest.head.quaternion);
  const dunk = b.air === 3;
  const t = dunk ? b.t / Math.max(0.3, b.dur) : b.t / 0.22;
  const lift = dunk ? smooth(t / 0.43) : smooth(t);
  const slam = dunk ? smooth((t - 0.73) / 0.27) : 0;
  const single = dunk && (b.style === 0 || b.style === 3);
  const straight = b.style === 6 && dunk;
  const swing = dunk ? smooth((t - 0.52) / 0.46) : 0;
  j.chest.getWorldQuaternion(frame);
  j.upperArmL.getWorldPosition(shoulders);
  j.upperArmR.getWorldPosition(contact);
  shoulders.add(contact).multiplyScalar(0.5);

  if (single) {
    // Windmill or a cocked arm. Finish on the same side of the rim.
    const theta = b.style === 3 ? smooth(t / 0.52) * Math.PI * 2 : -0.48 * (1 - smooth(t / 0.46));
    const c = Math.cos(theta),
      s = Math.sin(theta);
    const around = smooth((swing - 0.22) / 0.78);
    local.set(
      -0.61 + 0.5 * around,
      0.46 * c * (1 - swing) + 0.31 * swing - 0.16 * Math.sin(swing * Math.PI),
      -0.46 * s + 0.59 * smooth(swing / 0.7),
    );
    out.copy(local).applyQuaternion(frame).add(shoulders);
    normal.set(-0.49 * (1 - swing) - 0.8 * swing, -0.8 * c * (1 - swing) - 0.23 * swing, 0.8 * s - 0.5 * swing);
    along.set(0, c * (1 - swing) + 0.53 * swing, -s + swing);
    cup(rig, out, 'R', true, swing);
    return;
  }

  // Gather from the dribble, climb in front of the face, roll onto the
  // shooting hand. A two-handed finish rises earlier and pushes down.
  let high = -0.14 + 0.33 * lift,
    reach = 0.43 + 0.16 * lift;
  if (dunk) {
    const rise = b.style === 2 || b.style === 4 ? smooth((t - 0.42) / 0.36) : lift;
    high = -0.08 + 0.37 * rise - 0.08 * slam;
    reach = 0.47 + 0.082 * rise;
    if (straight) {
      reach += 0.04 * (1 - slam);
      high -= 0.14 * (1 - slam);
    }
  }
  local.set(dunk ? 0 : -0.027 * (1 - 0.35 * lift), high, reach);
  out.copy(local).applyQuaternion(frame).add(shoulders);
  for (const side of ['R', 'L'] as const) {
    const s = side === 'R' ? -1 : 1;
    normal.set(0.85 * s, !dunk && s === -1 ? -0.49 : -0.26, -0.45);
    along.set(0, 0.34 + 0.34 * lift, 1);
    cup(rig, out, side);
  }
}
