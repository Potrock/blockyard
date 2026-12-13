import type { HeldItem, PalmPose, ViewArm } from '@platform/client';
import { handMotion, palmItemScale } from '@platform/client';
import { Euler, Quat, Vec3 } from '@platform/client/math';
import { placePalm } from './arms';
import type { Rest } from './poses';

const { pad, channel, palmGrip } = handMotion;
export const { handOnProp } = handMotion;
const box = new Quat().setFromEuler(new Euler(.097, .218, -.044, 'YXZ'));
const stem = new Quat().setFromEuler(new Euler(.079, -.086, .158, 'YXZ'));
const upright = new Quat().setFromEuler(new Euler(.043, -.22, 0, 'YXZ'));
const turn = new Quat();
const wrist = new Vec3();
const elbow = new Vec3();

/**
 * Build the carry around the object. Local -Y of the hands points away from
 * the player. The pads sit against the sides and the thumbs on the near face.
 * Moving one common frame keeps both contacts through the placement gesture.
 */
export class Carry {
  private x = 0;
  private y = 0;
  private z = 0;
  private unit = 0;
  pose: Extract<PalmPose, 'block' | 'stem' | 'support'> = 'block';

  frame(item: HeldItem, r: Rest, half: number, aspect: number, size: number, drop: number) {
    const { min, max } = item.bounds;
    r.itemOffset.set(0, 0, 0);
    r.gripLocal.addVectors(min, max).multiplyScalar(.5);
    if (item.form === 'sprite' || item.form === 'model') {
      this.pose = 'support';
      const depth = 1.24;
      r.grip.set(half * depth * Math.min(aspect, 1.92) * .47, -half * depth * .57 - drop, -depth);
      r.itemRot.copy(upright);
      r.itemScale = size * palmItemScale(item.bounds, item.def?.hold?.scale);
      r.gripLocal.y = min.y + (max.y - min.y) * .01;
      this.unit = .049 * size;
      return;
    }
    const narrow = item.form === 'cross' || (max.x - min.x < .38 && max.z - min.z < .38);
    this.pose = narrow ? 'stem' : 'block';
    const depth = narrow ? 1.12 : 1.31;
    const edge = narrow ? .465 : .147;
    r.grip.set(half * depth * Math.min(aspect, 1.92) * edge, -half * depth * (narrow ? .548 : .39) - drop, -depth);
    r.itemRot.copy(narrow ? stem : box);
    if (narrow) {
      const width = Math.max(max.x - min.x, max.z - min.z);
      r.itemScale = (item.form === 'cross' ? .625 : Math.min(.76, .093 / width)) * size;
      r.gripLocal.y = min.y + Math.min((max.y - min.y) / 2, .143 * size / r.itemScale);
      // Centre the stem in the channel between the thumb and bent fingers.
      this.unit = .049 * size;
      this.x = channel.x;
      this.y = channel.y;
      this.z = channel.z;
    } else {
      r.itemScale = .352 * size;
      // Eight character voxels across a full cube. Follow a slab or a bed's
      // actual edges instead of reaching all the way around an empty cell.
      this.unit = r.itemScale / 8;
      this.x = (max.x - min.x) * 4 + 1.44;
      this.y = -Math.min(1.97, (max.y - min.y) * 4);
      this.z = (max.z - min.z) * 4 + 2.37;
    }
  }

  place(arm: ViewArm, side: 1 | -1, itemTurn: Quat, reach: number) {
    const narrow = this.pose === 'stem';
    arm.freeHand?.(true, this.pose);
    if (this.pose === 'support') {
      turn.copy(itemTurn).multiply(palmGrip(side, true));
      wrist.copy(pad).multiplyScalar(-this.unit).applyQuaternion(turn);
      elbow.set(.47 * side, -.53, .85);
    } else {
      wrist.set(side * this.x, this.y, this.z).multiplyScalar(this.unit).applyQuaternion(itemTurn);
      turn.copy(itemTurn).multiply(palmGrip(side, false));
      elbow.set(narrow ? .46 : side === 1 ? .72 : -.95, narrow ? -.47 : -.54, .85);
    }
    // The shared rig measures 6½ design units from elbow to wrist.
    const scale = 6.5 * this.unit / Math.max(.01, arm.wrist.length());
    placePalm(arm, turn, elbow, scale, Math.max(reach, .84), wrist);
  }
}
