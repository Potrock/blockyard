import type { Figure, Node } from '@platform/client';
import { figures } from '@platform/client/kits';
import { Mat4, Quat, Vec3 } from '@platform/client/math';
import { ICE } from '../rink';
import type { SkaterView } from './state';

/** Match the shared skater's reach. Keep a fixed length even on a deep stride. */
const MODEL_LENGTH = 1.45;
export const STICK = 1.25;

const up = new Vec3(0, 1, 0);
const forward = new Vec3();
const right = new Vec3();
const heel = new Vec3();
const aim = new Vec3();
const axis = new Vec3();
const across = new Vec3();
const along = new Vec3();
const pole = new Vec3();
const grip = new Vec3();
const offset = new Vec3();
const basis = new Mat4();
const left = new Vec3();
const lower = new Vec3();
const highTurn = new Quat();
const lowTurn = new Quat();
const handleL = new Quat().setFromAxisAngle(new Vec3(1, 0, 0), -0.41).multiply(new Quat().setFromAxisAngle(up, -0.64));
const handleR = new Quat().setFromAxisAngle(new Vec3(1, 0, 0), -0.24).multiply(new Quat().setFromAxisAngle(up, 0.71));

function align(node: Node) {
  // Keep the blade facing the direction of travel as the shaft leans.
  along.copy(forward).addScaledVector(axis, -forward.dot(axis));
  if (along.lengthSq() < 1e-6) along.copy(right);
  along.normalize();
  across.crossVectors(axis, along).normalize();
  node.quaternion.setFromRotationMatrix(basis.makeBasis(across, axis, along));
  node.scale.y = STICK / MODEL_LENGTH;
  node.position.copy(heel).addScaledVector(axis, STICK);
}

/** Match the stick and the two posed hands to a single frame. A loose puck,
 * a save and a celebration leave the free arm on its animated pose. */
export function stickPose(node: Node, fig: Figure, s: SkaterView, handling: boolean, time: number) {
  const rig = fig.rig;
  if (!rig) return;
  const j = rig.joints;
  const feet = fig.root.position;
  forward.set(0, 0, 1).applyQuaternion(fig.root.quaternion).setY(0).normalize();
  right.crossVectors(forward, up);
  const pull = Math.min(1, s.wind * 1.4);
  const release = s.shot > 0 && s.shot < 0.45 ? Math.sin((s.shot * Math.PI) / 0.45) : 0;
  const wobble = handling && !pull ? Math.sin(time * 7.5) * 0.16 : 0;
  const depth = 0.88 - pull * 1.1 + release * 0.41;
  const side = 0.22 + wobble + pull * 1.1 - release * 0.41;
  heel.copy(feet).addScaledVector(forward, depth).addScaledVector(right, side);
  heel.y = ICE + 0.02 + 1.13 * pull * pull + 0.91 * release;
  if (s.goalie || s.stun > 0 || s.freeHand) {
    const hand = s.goalie ? 'R' : 'L';
    const top = j[`grip${hand}`].getWorldPosition(aim);
    if (s.goalie)
      heel
        .copy(feet)
        .addScaledVector(forward, 0.75)
        .addScaledVector(right, 0.1)
        .setY(ICE + 0.02);
    else if (s.stun > 0)
      heel
        .copy(feet)
        .addScaledVector(right, 1.2)
        .setY(ICE + 0.02);
    axis.subVectors(top, heel);
    const reach = Math.min(STICK - 0.07, axis.length());
    axis.normalize();
    heel.copy(top).addScaledVector(axis, -reach);
    align(node);
    rig.fingers?.(hand, 0);
    return;
  }

  j.upperArmL.getWorldPosition(left);
  j.upperArmR.getWorldPosition(lower);
  // Anchor to the moving shoulders. The hands slide together on the shaft
  // as the skater crouches, winds up and transfers their weight.
  aim
    .lerpVectors(left, lower, 0.5)
    .addScaledVector(forward, 0.15 + 0.04 * release)
    .addScaledVector(right, -0.01 + 0.02 * pull)
    .addScaledVector(up, -0.13 + 0.15 * pull + 0.04 * release);
  axis.subVectors(aim, heel);
  const distance = Math.min(STICK - 0.19, axis.length());
  axis.normalize();
  align(node);
  const high = distance + 0.11;
  const low = distance - 0.16;
  highTurn.copy(node.quaternion).multiply(handleL);
  lowTurn.copy(node.quaternion).multiply(handleR);
  grip.copy(heel).addScaledVector(axis, high);
  pole.copy(right).multiplyScalar(-0.88).addScaledVector(up, -0.56).addScaledVector(forward, -0.36);
  figures.placeHand(rig, 'L', grip, highTurn, pole);
  rig.fingers?.('L', 0);
  if (handling || pull || release) {
    offset.copy(heel).addScaledVector(axis, low);
    pole.copy(right).multiplyScalar(0.81).addScaledVector(up, -0.45).addScaledVector(forward, -0.62);
    figures.placeHand(rig, 'R', offset, lowTurn, pole);
    rig.fingers?.('R', 0);
  }
}
