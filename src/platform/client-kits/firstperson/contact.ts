import type { Client, ClientKit, ViewArm } from '@platform/client';
import { Euler, Mat4, MathUtils, Quat, Vec3 } from '@platform/client/math';
import { placePalm } from './arms';
import { followWrist, hasHandle } from './attachment';

/** World-space contact with scenery, for use after firstPerson.standard().
 * Use client.scene.propPoint for the pose actually shown this frame. */
export interface HandContact {
  at: { x: number; y: number; z: number };
  /** Palm rotation in the view. Fingers extend down local -Y and curl into +Z. */
  rotation?: Quat;
  /** Contact point relative to the wrist in the unscaled hand, in metres. */
  palm?: [number, number, number];
  /** 0 for closed, 1 for fully relaxed. */
  open?: number;
  /** Apparent distance in the first-person layer, in metres. */
  depth?: number;
}

export type ContactTarget = (client: Client, hand: 'left' | 'right') => HandContact | null;

const palm: [number, number, number] = [0, -0.135, 0.076];

class Hand {
  private weight = 0;
  private target = new Vec3();
  private local = new Mat4();
  private turn = new Quat();
  private elbow = new Vec3();
  private offset = new Vec3();
  private readonly rest: Quat;

  constructor(private side: -1 | 1) {
    this.rest = new Quat().setFromEuler(new Euler(1.87, side * 0.64, side * 0.18, 'YXZ'));
  }

  reset() {
    this.weight = 0;
  }

  apply(client: Client, arm: ViewArm, contact: HandContact | null, dt: number) {
    const { root, camera } = client.view;
    const { fist } = arm;
    const parent = fist.parent;
    if (!contact || !parent?.visible || arm.occupied || !arm.freeHand || !fist.visible || !arm.forearm.visible || hasHandle(arm))
      return this.reset();
    const depth = MathUtils.clamp(contact.depth ?? 1.12, 0.5, 3);
    if (!client.view.project(contact.at, depth, this.target)) return this.reset();
    // Ease out near the edge of the window, or before a hand would cross
    // all the way over the other one when the player looks sideways.
    const h = Math.tan((camera.fov * Math.PI) / 360) * depth;
    const x = (this.target.x * this.side) / (h * camera.aspect),
      y = this.target.y / h;
    const limit = Math.max(Math.abs(x), -y, y + 0.48, 0.64 - x);
    this.weight = Math.min(this.weight + Math.min(dt, 0.05) * 5, 1 - MathUtils.smoothstep(limit, 0.78, 1.1));
    if (this.weight <= 0) return;
    // The standard kit already placed a breathing, walking wrist relative
    // to its own parent. Resolve back into that space, keeping its sleeve.
    this.local.copy(parent.matrixWorld).invert().multiply(root.matrixWorld);
    this.turn.setFromRotationMatrix(this.local).multiply(contact.rotation ?? this.rest);
    this.offset
      .set(...(contact.palm ?? palm))
      .multiplyScalar(fist.scale.x)
      .applyQuaternion(this.turn);
    this.target.applyMatrix4(this.local).sub(this.offset);
    const w = MathUtils.smoothstep(this.weight, 0, 1);
    this.target.lerp(fist.position, 1 - w);
    this.turn.slerp(fist.quaternion, 1 - w);
    this.elbow
      .set(this.side * 0.75, -0.64, 0.86)
      .transformDirection(this.local)
      .normalize();
    this.offset.subVectors(arm.forearm.position, fist.position).normalize();
    this.elbow.lerp(this.offset, 1 - w).normalize();
    placePalm(arm, this.turn, this.elbow, fist.scale.x, 0.82, this.target);
    followWrist(arm);
    arm.relax?.(MathUtils.lerp(0.9, MathUtils.clamp(contact.open ?? 0.25, 0, 1), w));
  }
}

/** Reach toward a moving handle with either or both free hands. No state is
 * sent to the host. Returning null restores that hand's ordinary animation. */
export function contact(sample: ContactTarget): ClientKit {
  const left = new Hand(-1),
    right = new Hand(1);
  return {
    name: 'firstPerson.contact',
    late(client, dt) {
      const view = client.view,
        rig = view.arms.humanoid;
      if (!view.visible || !rig || view.held) {
        left.reset();
        right.reset();
        return;
      }
      const l = sample(client, 'left'),
        r = sample(client, 'right');
      if (l || r) view.root.updateMatrixWorld(true);
      left.apply(client, rig.L, l, dt);
      right.apply(client, rig.R, r, dt);
    },
    dispose() {
      left.reset();
      right.reset();
    },
  };
}
