import { Euler, Quat, Vec3 } from '@platform/client/math';
import { placePalm } from './arms';
import type { ViewArm } from '@platform/client';

const facing = (side: number) => new Quat().setFromEuler(new Euler(Math.PI / 2, 0, -side * Math.PI / 2, 'YZX'));
const offer = (side: number) => new Quat().setFromEuler(new Euler(Math.PI / 2, .47 * side, 0, 'YXZ'))
  .multiply(new Quat().setFromEuler(new Euler(0, Math.PI, 0)));
const offerR = offer(1), offerL = offer(-1);
const right = facing(1);
const left = facing(-1);
const pad = new Vec3(0, -3.27, 1.46);
const channel = new Vec3(2.35, 0, 3.13);
const turn = new Quat();
const elbow = new Vec3();

/** Pose a free hand at its animated wrist. Keep the elbow and the prop's handedness. */
export function handOnProp(arm: ViewArm, side: 1 | -1, orientation: Quat, center: Vec3, support: boolean) {
  const { fist, forearm, upper } = arm;
  arm.freeHand?.(true, support ? 'support' : 'stem');
  const scale = fist.scale.x;
  const grip = support ? (side === 1 ? offerR : offerL) : (side === 1 ? right : left);
  turn.copy(orientation).multiply(grip);
  elbow.subVectors(forearm.position, fist.position);
  const reach = elbow.length() + upper.position.distanceTo(forearm.position);
  placePalm(arm, turn, elbow, scale, reach, fist.position);
  if (support) center.copy(pad).applyQuaternion(turn);
  else center.set(-side * channel.x, 0, -channel.z).applyQuaternion(orientation);
  center.multiplyScalar(scale * arm.wrist.length() / 6.5).add(fist.position);
}
