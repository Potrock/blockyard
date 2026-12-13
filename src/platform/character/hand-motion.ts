import { Euler, MathUtils, Matrix4 as Mat4, Quaternion as Quat, Vector3 as Vec3 } from 'three';
import { PALM_SPAN } from './prop';
export { HANDLE_PALM } from './prop';

/** Browser, game and offline preview share wrist placement in camera space.
 * The pose operates on transforms only and does not need a graphics context. */
interface Joint {
  position: Vec3;
  quaternion: Quat;
  scale: Vec3;
}
export interface PalmArm {
  upper: Joint;
  forearm: Joint;
  fist: Joint;
  elbow: Vec3;
  wrist: Vec3;
  freeHand?(active: boolean, pose?: 'stem' | 'support' | 'tray'): void;
}
type Triple = [number, number, number];
export const HELD_SCALE = 0.52;
export const DEFAULT_ARM_SCALE = 1.2;
export const DEFAULT_REACH: readonly [number, number] = [0.55, 0.72];

interface GaitInput {
  onGround: boolean;
  flying: boolean;
  inVehicle: boolean;
  sprinting: boolean;
  crouching: boolean;
  bob: { phase: number; amount: number };
}
export const palmSize = (aspect: number) => Math.min(1, 0.29 + 0.52 * aspect);
export const palmScale = (heldScale: number, fitScale: number, size: number) => (0.748 / heldScale) * fitScale * size;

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
    const breath = Math.sin(time * 1.7 + (left ? 0.6 : 0));
    const stride = gait.stride * side;
    const forward = Math.max(0, stride);
    const { air, run, crouch } = gait;
    const depth = (left ? 1.08 : 1.02) + size * (stride * 0.078 + air * 0.049);
    const edge = (left ? 0.696 : 0.619) - 0.105 * forward + air * 0.035 + 0.023 * busy;
    const lift = (left ? -0.791 : -0.745) + stride * 0.108 + 0.056 * forward + run * 0.021 + 0.091 * air + 0.015 * crouch;
    this.position.set(
      side * half * depth * edge * Math.min(2, aspect),
      half * depth * (lift - 0.048 * busy + 0.009 * breath) - drop,
      -depth,
    );

    // The upper arm trails the movement. Roll the palm in, with a small
    // difference in pronation between the hands even when standing still.
    const pitch = (left ? 1.921 : 1.986) + 0.155 * stride + 0.016 * breath + 0.111 * air;
    const yaw = (left ? 0.35 : 0.47) - 0.098 * stride;
    const q = this.rotation.setFromEuler(turn.set(pitch, side * yaw, 0, 'YXZ'));
    this.elbow.set(0, 1, 0).applyQuaternion(q);
    const roll = (left ? 0.35 : 0.456) - 0.34 * run - 0.14 * air;
    const flex = (left ? -0.15 : -0.055) + 0.062 * run - 0.038 * air;
    q.multiply(palm.setFromEuler(turn.set(flex, side * roll, side * (0.103 + 0.068 * stride - 0.144 * run), 'YXZ')));
    this.open = MathUtils.lerp((left ? 0.904 : 0.858) + 0.023 * breath - 0.57 * run - 0.04 * forward, 1, air);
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

  frame(
    me: GaitInput,
    dt: number,
    time: number,
    half: number,
    aspect: number,
    size: number,
    drop: number,
    leftDrop: number,
    busy: boolean,
  ) {
    const ease = 1 - Math.exp(-15 * dt);
    const airborne = !me.onGround && !me.flying && !me.inVehicle;
    this.run += (Number(me.sprinting && !airborne) - this.run) * ease;
    this.air += (Number(airborne) - this.air) * ease;
    this.crouch += (Number(me.crouching) - this.crouch) * ease;
    this.busy += (Number(busy) - this.busy) * ease;
    // Respect the view-bobbing setting. The foot phase advances with actual
    // travel, so the forward hand changes sides once per footfall.
    const stride = Math.sin(me.bob.phase) * me.bob.amount * (0.44 + 0.68 * this.run);
    this.stride += (stride - this.stride) * (1 - Math.exp(-33 * dt));
    this.right.sample(this, time, half, aspect, size, drop, 0);
    this.left.sample(this, time, half, aspect, size, leftDrop, this.busy);
  }
}

const _a = new Vec3();
const _b = new Vec3();
const _c = new Vec3();
const _d = new Vec3();
const _m = new Mat4();

/** A bone's turn: its +y along `y` (it hangs down its -y), its +z as near `z` as goes. */
export function boneBasis(y: Vec3, z: Vec3, out: Quat): Quat {
  const zz = _c.copy(z).addScaledVector(y, -z.dot(y));
  if (zz.lengthSq() < 1e-8) zz.set(0, 0, 1).addScaledVector(y, -y.z);
  zz.normalize();
  _m.makeBasis(_d.crossVectors(y, zz), y, zz);
  return out.setFromRotationMatrix(_m);
}

/** A free hand rotates directly at the wrist, without an item's attachment transform. */
export function placePalm(h: PalmArm, wristTurn: Quat, elbowDir: Vec3, scale: number, reach: number, wrist?: Vec3) {
  if (wrist) h.fist.position.copy(wrist);
  else h.fist.position.set(0, 0, 0);
  h.fist.quaternion.copy(wristTurn);
  h.fist.scale.setScalar(scale);
  extendArm(h, elbowDir, scale, reach);
}

export function extendArm(h: PalmArm, elbowDir: Vec3, scale: number, reach: number) {
  const wrist = h.fist.position;
  const y = _b.copy(elbowDir).normalize();
  boneBasis(y, _a.set(0, 0, 1).applyQuaternion(h.fist.quaternion), h.forearm.quaternion);
  h.forearm.position.copy(wrist).addScaledVector(y, h.wrist.length() * scale);
  h.forearm.scale.setScalar(scale);
  const upperLen = h.elbow.length() * scale;
  const stretch = Math.max(1, (reach - h.wrist.length() * scale) / Math.max(1e-3, upperLen));
  h.upper.quaternion.copy(h.forearm.quaternion);
  h.upper.position.copy(h.forearm.position).addScaledVector(y, upperLen * stretch);
  h.upper.scale.set(scale, scale * stretch, scale);
}

const facing = (side: number) => new Quat().setFromEuler(new Euler(Math.PI / 2, 0, (-side * Math.PI) / 2, 'YZX'));
const offer = (side: number) =>
  new Quat().setFromEuler(new Euler(Math.PI / 2, 0.47 * side, 0, 'YXZ')).multiply(new Quat().setFromEuler(new Euler(0, Math.PI, 0)));
const offerR = offer(1),
  offerL = offer(-1);
const right = facing(1);
const left = facing(-1);
export const pad = new Vec3(0, -3.27, 1.46);
export const channel = new Vec3(2.35, 0, 3.13);

/** Rest the weight a little closer to the wrists than the middle of the palm. */
export const palmDepth = 0.055;
export const palmSpacing = (span: number = PALM_SPAN.normal) => MathUtils.clamp(span, PALM_SPAN.min, PALM_SPAN.max) / 2;

/** A quest selection displaces a conflicting default, whichever side stores it. */
export function hiddenSlot(left: string | undefined, right: string | undefined, selectedL: boolean, selectedR: boolean) {
  if (!left || !right || (left !== 'both' && right !== 'both')) return;
  return selectedR && !selectedL ? 'left' : 'right';
}

/** Both empty wrists move independently. Average their stride before
 * positioning either palm, so the load bobs instead of seesawing. */
export function parcelCenter(out: Vec3, right: Vec3, left: Vec3, scale: number) {
  out.addVectors(right, left).multiplyScalar(0.5);
  out.x *= 0.54;
  out.y -= 0.032 * scale;
  out.z -= 0.45;
  return out;
}

const tilt = new Quat();
const elbow = new Vec3();
export const palmGrip = (side: 1 | -1, support: boolean) => (support ? (side === 1 ? offerR : offerL) : side === 1 ? right : left);
const baseTurn = new Quat();
const touch = new Vec3();
const rest = new Vec3();

/** One prop transform in the common view layer. Work back through the
 * independent wrist parents to put each pad on the same level base. */
export function braceParcel(arm: PalmArm, side: 1 | -1, parent: Joint, center: Vec3, span?: number, anchor?: Joint) {
  arm.freeHand?.(true, 'tray');
  const scale = Math.abs(arm.fist.scale.x);
  baseTurn.copy(parent.quaternion).invert();
  rest.subVectors(center, parent.position).applyQuaternion(baseTurn);
  if (anchor) {
    anchor.position.copy(rest);
    anchor.quaternion.copy(baseTurn);
    anchor.scale.setScalar(scale);
  }
  tilt.copy(baseTurn).multiply(palmGrip(side, true));
  touch
    .set(side * palmSpacing(span) * scale, 0, palmDepth * scale)
    .applyQuaternion(baseTurn)
    .add(rest);
  touch.addScaledVector(_a.copy(pad).applyQuaternion(tilt), (-scale * arm.wrist.length()) / 6.5);
  elbow.set(0.83 * side, -0.5, 0.82).applyQuaternion(baseTurn);
  placePalm(arm, tilt, elbow, scale, 0.84, touch);
}
/** Pose a free hand at its animated wrist. Keep the elbow and the prop's handedness. */
export function handOnProp(arm: PalmArm, side: 1 | -1, orientation: Quat, center: Vec3, support: boolean) {
  const { fist, forearm, upper } = arm;
  arm.freeHand?.(true, support ? 'support' : 'stem');
  const scale = fist.scale.x;
  const grip = palmGrip(side, support);
  tilt.copy(orientation).multiply(grip);
  elbow.subVectors(forearm.position, fist.position);
  const reach = elbow.length() + upper.position.distanceTo(forearm.position);
  placePalm(arm, tilt, elbow, scale, reach, fist.position);
  if (support) center.copy(pad).applyQuaternion(tilt);
  else center.set(-side * channel.x, 0, -channel.z).applyQuaternion(orientation);
  center.multiplyScalar((scale * arm.wrist.length()) / 6.5).add(fist.position);
}

export const orient = ([x, y, z]: Triple) => new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), 'YXZ');

/** These two transforms are shared by the live view layer and the Studio fitting room. */
export function fitProp(prop: Joint & { rotation: Euler }, opts: { rotation?: Triple; offset?: Triple; pivot?: Triple; scale?: number }) {
  prop.rotation.copy(orient(opts.rotation ?? [0, 0, 0]));
  prop.position
    .set(...(opts.pivot ?? [0, 0, 0]))
    .multiplyScalar(-(opts.scale ?? 1) / 16)
    .applyQuaternion(prop.quaternion);
  if (opts.offset) {
    const [x, y, z] = opts.offset;
    prop.position.x += x / 16;
    prop.position.y += y / 16;
    prop.position.z += z / 16;
  }
  prop.scale.setScalar(opts.scale ?? 1);
}

export type HandPose = 'idle' | 'run' | 'jump';

/** The fitting room and MCP use the same phase, camera and blend inputs.
 * A still gets a settled gait, while an interactive preview can ease into it. */
export const HAND_FOV = 70;
export function sampleHands(gait: HandGait, pose: HandPose, time: number, aspect: number, dt = 0.5) {
  const phase = time ? time * 10.2 : Math.PI / 2;
  const me = {
    onGround: pose !== 'jump',
    flying: false,
    inVehicle: false,
    crouching: false,
    sprinting: pose === 'run',
    bob: { amount: Number(pose === 'run'), phase },
  };
  const size = palmSize(aspect);
  gait.frame(me, dt, time, Math.tan((HAND_FOV * Math.PI) / 360), aspect, size, 0, 0, false);
  return { phase, scale: palmScale(HELD_SCALE, DEFAULT_ARM_SCALE, size), bob: 0.004 * Math.sin(time * 1.7) };
}

/** Orient the object and pose any hand that is holding its weight. */
export function mountProp(
  anchor: Joint,
  arm: PalmArm,
  side: 1 | -1,
  mount: 'handle' | 'support' | 'palm' | 'wrist' | undefined,
  angle: Quat,
) {
  anchor.scale.copy(arm.fist.scale);
  if (mount === 'handle' || mount === 'support') {
    handOnProp(arm, side, angle, anchor.position, mount === 'support');
    anchor.quaternion.copy(angle);
  } else {
    anchor.position.copy(arm.fist.position);
    anchor.quaternion.copy(mount === 'palm' ? arm.fist.quaternion : arm.forearm.quaternion);
  }
}
