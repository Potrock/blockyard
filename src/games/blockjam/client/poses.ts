import type { ClientKit, FigureRig } from '@platform/client';
import { figures } from '@platform/client/kits';
import { Euler, Quat, Vec3 } from '@platform/client/math';
import { rim, RIM_RADIUS } from '../court';
import { HANG } from '../moves';
import { dribbleHeight } from './dribble';
import type { JamView } from './state';

/**
 * The ballers' poses, over the figures kit's running and jumping (this kit runs after it): a big
 * head on everyone; the dribble (the right hand pumping in time with the ball, the left arm out to
 * keep the man off); a jump shot (a gather and flick); a leap's arms up
 * high; seven dunks (a tomahawk, a two-hander, a 360, a windmill, a front flip, a reverse, a
 * superman) and an alley-oop's catch; hanging on the rim; knocked flat and getting up.
 */

/** How big the heads are (arcade). */
export const HEAD = 1.52;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
const e1 = new Euler(0, 0, 0, 'YXZ');
const q1 = new Quat();
const rot = (x: number, y = 0, z = 0) => q1.setFromEuler(e1.set(x, y, z, 'YXZ'));

type Joints = FigureRig['joints'];
type Rest = FigureRig['rest'];

/** An arm set from rest: the shoulder turned (x forward-and-up when negative, negative z out), the elbow bent. */
function arm(j: Joints, rest: Rest, side: 'L' | 'R', x: number, z: number, bend: number, y = 0) {
  const s = side === 'L' ? -1 : 1;
  j[`upperArm${side}`].quaternion.copy(rest[`upperArm${side}`].quaternion).multiply(rot(x, y * s, z * s));
  j[`lowerArm${side}`].quaternion.copy(rest[`lowerArm${side}`].quaternion).multiply(rot(-bend, 0, 0));
}

/** Legs tucked up (a flip), or dangling (hanging on the rim). */
function legs(j: Joints, rest: Rest, hip: number, knee: number) {
  for (const side of ['L', 'R'] as const) {
    j[`upperLeg${side}`].quaternion.copy(rest[`upperLeg${side}`].quaternion).multiply(rot(-hip, 0, side === 'L' ? 0.08 : -0.08));
    j[`lowerLeg${side}`].quaternion.copy(rest[`lowerLeg${side}`].quaternion).multiply(rot(knee, 0, 0));
  }
}

export function posesKit(view: JamView): ClientKit {
  return {
    name: 'jam.poses',
    frame(client, dt) {
      for (const m of view.moments) {
        if (m.k !== 'shove' && m.k !== 'steal') continue;
        const player = view.ballers.get(m.by);
        if (!player) continue;
        if (m.k === 'shove') player.shovedAt = client.time;
        else player.swipedAt = client.time;
      }
      for (const fig of client.figures.all) {
        const rig = fig.rig;
        const id = fig.player;
        if (!rig || !id) continue;
        const j = rig.joints;
        const rest = rig.rest;
        j.head.scale.setScalar(HEAD);
        const b = view.ballers.get(id);
        if (!b) continue;
        const holding = view.holder === id;
        // Knocked down: flat on their back, arms out; up again as it wears off.
        if (b.stun > 0) {
          const t = b.stun > 0.35 ? 1 : b.stun / 0.35;
          const r = rest.hips.position;
          j.hips.position.set(r.x, r.y - (r.y - 0.2) * t, r.z - 0.4 * t);
          j.hips.quaternion.copy(rest.hips.quaternion).multiply(rot(1.45 * t));
          arm(j, rest, 'R', -1.4 * t, 1.1 * t, 0.4 * t);
          arm(j, rest, 'L', -1.4 * t, 1.1 * t, 0.4 * t);
          legs(j, rest, 0.2 * t, 0.5 * t);
          continue;
        }
        switch (b.air) {
          case 1: {
            // The ball pulls both hands into the gather. After release,
            // keep the shooting hand extended, then snap the wrist.
            if (!holding) {
              const snap = smooth(b.t / 0.28);
              j.neck.quaternion.copy(rest.neck.quaternion).multiply(rot(-0.28));
              arm(j, rest, 'R', -2.02, -0.25, 0.24);
              arm(j, rest, 'L', -1.4, -0.34, 0.63);
              j.handR.quaternion.copy(rest.handR.quaternion).multiply(rot(0.65 * snap, 1.22, 0));
              rig.fingers?.('R', 0.87);
              rig.fingers?.('L', 0.79);
            }
            continue;
          }
          case 2:
            // A leap: reach up on either side of the head.
            for (const side of hands) {
              arm(j, rest, side, -2.89, -0.59, 0.12);
              rig.fingers?.(side, 0.96);
            }
            continue;
          case 3:
            if (!holding && b.t > 0.84 * b.dur) atBasket(rig, b.style, 1, 0);
            else dunkPose(rig, b.style, b.t / Math.max(0.3, b.dur));
            continue;
          case 4:
            atBasket(rig, b.style, 1, b.t);
            legs(j, rest, 0.35 + Math.sin(b.t * 18) * 0.15, 0.6);
            continue;
          case 5: {
            const fall = smooth(b.t / 0.18);
            for (const side of hands) {
              arm(j, rest, side, -2.18 + fall * 1.08, -0.38, 0.33 + fall * 0.27);
              rig.fingers?.(side, 0.85 - fall * 0.35);
            }
            continue;
          }
        }
        // A shove: both hands thrust out ahead; a swipe: one hand slapping across.
        const sh = client.time - (b.shovedAt ?? -9);
        if (sh < 0.35) {
          const k = Math.sin((sh / 0.35) * Math.PI);
          arm(j, rest, 'R', -1.5 * k, 0.15, 0.2);
          arm(j, rest, 'L', -1.5 * k, 0.15, 0.2);
          j.chest.quaternion.multiply(rot(0.35 * k));
          continue;
        }
        const sw = client.time - (b.swipedAt ?? -9);
        if (sw < 0.3) {
          const k = sw / 0.3;
          arm(j, rest, 'R', -1.3, 0.2 - 1.2 * k, 0.2, -0.8 + 1.6 * k);
          continue;
        }
        if (holding) {
          // The dribble: the ball goes down and comes back up to the hand, faster at a run.
          const speed = fig.state.speed ?? 0;
          const next = view.dribble + dt * (8.5 + speed * 0.6);
          view.bounced = view.dribble < Math.PI && next >= Math.PI;
          view.dribble = next % (Math.PI * 2);
          const h = dribbleHeight(view.dribble);
          // Drop the elbow through the push. The hand turns palm-down and
          // leads the next catch, with the ball outside the right knee.
          const pump = 0.5 + 0.5 * Math.cos(view.dribble + 0.14);
          arm(j, rest, 'R', -0.55 - 0.34 * pump, -0.24, 0.39 + 0.65 * pump);
          j.handR.quaternion.copy(rest.handR.quaternion).multiply(rot(0.05 + 0.31 * pump, 1.34, -0.06));
          rig.fingers?.('R', 0.75 + 0.13 * pump);
          arm(j, rest, 'L', -0.64, -0.37, 0.52 + h * 0.15, 0.24);
        } else {
          const planted = smooth(1 - (fig.state.speed ?? 0) / 3);
          if (planted) ready(rig, view.focus, planted, client.time * 3.5 + (fig.id ?? 0) * 2.4);
        }
      }
    },
  };
}

const hands = ['L', 'R'] as const;
const target = new Quat();
const look = new Vec3();

/** Settle into a guard stance, tracking the ball with the eyes and shoulders.
 * Blend away at a jog so the shared running cycle takes over. */
function ready(rig: FigureRig, ball: JamView['focus'], weight: number, phase: number) {
  const { joints: j, rest } = rig;
  const rock = Math.sin(phase);
  const bend = 0.37 + 0.045 * Math.cos(2 * phase);
  let yaw = 0,
    pitch = 0;
  if (ball) {
    rig.root.worldToLocal(look.copy(ball));
    const d = 0.6 + Math.hypot(look.x, look.z);
    yaw = look.x / d;
    pitch = Math.max(-0.45, Math.min(0.19, (1.4 - look.y) / d));
  }
  j.hips.position.x += 0.032 * rock * weight;
  j.hips.position.y -= (1 - Math.cos(bend) * Math.cos(0.19)) * weight * 0.68;
  j.chest.quaternion.multiply(rot(0.2 * weight, 0.23 * yaw * weight, 0.037 * rock * weight));
  j.neck.quaternion.multiply(rot((pitch - 0.22) * weight, 0.61 * yaw * weight));
  for (const side of hands) {
    const s = side === 'L' ? 1 : -1;
    const reach = s * (0.065 * rock + 0.18 * yaw);
    j[`upperLeg${side}`].quaternion.slerp(target.copy(rest[`upperLeg${side}`].quaternion).multiply(rot(-bend, s * 0.16, s * 0.19)), weight);
    j[`lowerLeg${side}`].quaternion.slerp(target.copy(rest[`lowerLeg${side}`].quaternion).multiply(rot(2 * bend)), weight);
    j[`foot${side}`].quaternion.multiply(rot(-bend * weight, 0, -s * 0.19 * weight));
    j[`upperArm${side}`].quaternion.slerp(
      target.copy(rest[`upperArm${side}`].quaternion).multiply(rot(-0.68 - reach, s * 0.21, s * 0.69)),
      weight,
    );
    j[`lowerArm${side}`].quaternion.slerp(target.copy(rest[`lowerArm${side}`].quaternion).multiply(rot(-0.79)), weight);
    j[`hand${side}`].quaternion.multiply(rot(-0.15 * weight, -s * 0.47 * weight));
    rig.fingers?.(side, 0.4 + weight * 0.42);
  }
}

const up = new Vec3(0, 1, 0);
const east = rim(1);
const west = rim(-1);
const feet = new Vec3();
const face = new Quat();
const localFace = new Quat();
const offset = new Vec3();
const palm = new Vec3();
const pole = new Vec3();
const hand = new Quat();
const gripWidth = 0.27;
const gripDepth = Math.sqrt(RIM_RADIUS ** 2 - gripWidth ** 2);

/** The move ends half a metre from the rim, from any direction. Turn the
 * pose in the player's frame. Give the head room under the near edge and
 * raise the shoulders so the held ball goes through the middle. */
function atBasket(rig: FigureRig, style: number, u: number, hanging?: number) {
  const weight = smooth((u - 0.56) / 0.4);
  if (!weight) return;
  const { joints: j, rest } = rig;
  rig.root.getWorldPosition(feet);
  const basket = feet.x > 0 ? east : west;
  const dx = basket.x - feet.x;
  const dz = basket.z - feet.z;
  const distance = Math.hypot(dx, dz);
  if (distance > 3 || distance < 0.01) return;
  face.setFromAxisAngle(up, Math.atan2(dx, dz));
  rig.root.getWorldQuaternion(localFace).invert().multiply(face);
  j.hips.quaternion.slerp(localFace, weight);
  j.spine.quaternion.slerp(rest.spine.quaternion, weight);
  j.chest.quaternion.slerp(rest.chest.quaternion, weight);
  const single = style === 0 || style === 3;
  const lift = single ? 0.33 : 0.43;
  const stretch = hanging === undefined ? 0 : smooth(hanging / (HANG * 0.64));
  offset.set(0, lift + (0.155 - lift) * stretch, -0.135).applyQuaternion(localFace);
  j.hips.position.lerp(rest.hips.position, weight).addScaledVector(offset, weight);
  if (hanging === undefined) return;
  j.neck.quaternion.copy(rest.neck.quaternion).multiply(rot(-0.28));
  j.head.quaternion.copy(rest.head.quaternion);
  for (const side of hands) {
    const s = side === 'L' ? 1 : -1;
    palm
      .set(s * gripWidth, 0, -gripDepth)
      .applyQuaternion(face)
      .add(basket);
    hand.copy(face).multiply(rot(-2.7, s * 0.65, -s * 0.43));
    pole.set(s * 0.75, -1, 0).applyQuaternion(face);
    figures.placeHand(rig, side, palm, hand, pole);
    rig.fingers?.(side, 0.12);
  }
}

/** Legs and trunk through the dunk. The hands take their pose from the ball
 * in gatherBall, once the shoulders are in place. */
function dunkPose(rig: FigureRig, style: number, u: number) {
  const { joints: j, rest } = rig;
  const slam = smooth((u - 0.7) / 0.26);
  atBasket(rig, style, u);
  switch (style) {
    case 0:
    case 3: // Balance the one-handed tomahawk or windmill with the free arm.
      arm(j, rest, 'L', -0.84 - slam * 0.7, -0.71 + slam * 0.37, 0.45);
      rig.fingers?.('L', 0.78);
      legs(j, rest, 0.5, 0.9);
      break;
    case 1: // Two-handed power slam.
      legs(j, rest, 0.7, 1.4);
      break;
    case 2: // A complete turn.
      j.hips.quaternion.multiply(rot(0, smooth(u / 0.85) * Math.PI * 2));
      legs(j, rest, 0.6, 1.1);
      break;
    case 4: // Tuck, flip, straighten.
      j.hips.quaternion.multiply(rot(-smooth(u / 0.8) * Math.PI * 2));
      legs(j, rest, 1.6 * (1 - slam), 2 * (1 - slam) + 0.3);
      break;
    case 5: // Reverse: lead with the back, then turn into the basket.
      j.hips.quaternion.multiply(rot(0, (1 - smooth((u - 0.24) / 0.6)) * Math.PI));
      legs(j, rest, 0.4, 0.8);
      break;
    case 6: {
      // Fly horizontally, then swing the legs through on arrival.
      const lay = smooth(u / 0.4) * (1 - slam);
      j.hips.quaternion.multiply(rot(-1.2 * lay));
      legs(j, rest, -0.3 * lay, 0.2);
      break;
    }
    default: // Alley-oop.
      legs(j, rest, 0.6, 1.1);
  }
}
