import type { Me } from '@platform/client';
import { Euler, MathUtils, Quat, Vec3 } from '@platform/client/math';

export const palmSize = (aspect: number) => Math.min(1, .29 + .52 * aspect);
export const palmScale = (heldScale: number, fitScale: number, size: number) => (.748 / heldScale) * fitScale * size;

const turn = new Euler();
const palm = new Quat();

/**
 * A free wrist has its own place in the view, independent of the other hand's
 * item and its animation. Work in fractions of the view height so a narrow
 * window brings both hands in without putting them over the crosshair.
 */
class Wrist {
  position = new Vec3();
  rotation = new Quat();
  elbow = new Vec3();
  open = 1;

  constructor(private side: 1 | -1) {}

  sample(gait: HandGait, time: number, half: number, aspect: number, size: number, drop: number, busy: number) {
    const side = this.side;
    const left = side < 0;
    const breath = Math.sin(time * 1.7 + (left ? .6 : 0));
    const stride = gait.stride * side;
    const forward = Math.max(0, stride);
    const { air, run, crouch } = gait;
    const depth = (left ? 1.08 : 1.02) + size * (stride * .078 + air * .049);
    const edge = (left ? .696 : .619) - .105 * forward + air * .035 + .023 * busy;
    const lift = (left ? -.791 : -.745) + stride * .108 + .056 * forward + run * .021 + .091 * air + .015 * crouch;
    this.position.set(
      side * half * depth * edge * Math.min(2, aspect),
      half * depth * (lift - .048 * busy + .009 * breath) - drop,
      -depth,
    );

    // The upper arm trails the movement. Roll the palm in, with a small
    // difference in pronation between the hands even when standing still.
    const pitch = (left ? 1.921 : 1.986) + .155 * stride + .016 * breath + .111 * air;
    const yaw = (left ? .35 : .47) - .098 * stride;
    const q = this.rotation.setFromEuler(turn.set(pitch, side * yaw, 0, 'YXZ'));
    this.elbow.set(0, 1, 0).applyQuaternion(q);
    const roll = (left ? .35 : .456) - .34 * run - .14 * air;
    const flex = (left ? -.15 : -.055) + .062 * run - .038 * air;
    q.multiply(palm.setFromEuler(turn.set(flex, side * roll, side * (.103 + .068 * stride - .144 * run), 'YXZ')));
    this.open = MathUtils.lerp((left ? .904 : .858) + .023 * breath - .57 * run - .04 * forward, 1, air);
  }
}

/** Only smooth the weights, never the screen coordinates (a resize is immediate). */
export class HandGait {
  readonly right = new Wrist(1);
  readonly left = new Wrist(-1);
  run = 0;
  stride = 0;
  air = 0;
  crouch = 0;
  private busy = 0;

  frame(me: Pick<Me, 'onGround' | 'flying' | 'inVehicle' | 'sprinting' | 'crouching' | 'bob'>, dt: number, time: number, half: number, aspect: number, size: number, drop: number, leftDrop: number, busy: boolean) {
    const ease = 1 - Math.exp(-15 * dt);
    const airborne = !me.onGround && !me.flying && !me.inVehicle;
    this.run += (Number(me.sprinting && !airborne) - this.run) * ease;
    this.air += (Number(airborne) - this.air) * ease;
    this.crouch += (Number(me.crouching) - this.crouch) * ease;
    this.busy += (Number(busy) - this.busy) * ease;
    // Respect the view-bobbing setting. The foot phase advances with actual
    // travel, so the forward hand changes sides once per footfall.
    const stride = Math.sin(me.bob.phase) * me.bob.amount * (.44 + .68 * this.run);
    this.stride += (stride - this.stride) * (1 - Math.exp(-33 * dt));
    this.right.sample(this, time, half, aspect, size, drop, 0);
    this.left.sample(this, time, half, aspect, size, leftDrop, this.busy);
  }
}
