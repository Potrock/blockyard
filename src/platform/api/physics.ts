import type { Vec3, Prop } from './types';

/** Full dimensions in world blocks. Bodies start at their centre of mass. */
export interface BodyOptions {
  position: Vec3;
  size: Vec3;
  shape?: 'box' | 'sphere' | 'cylinder';
  /** Zero (the default) makes a fixed collider. */
  mass?: number;
  fixedRotation?: boolean;
  damping?: number;
  yaw?: number;
  friction?: number;
  bounce?: number;
  /** A synchronized prop to move with the body. Its pivot must be at the centre. */
  prop?: Prop;
}
export interface RigidBody {
  readonly position: Readonly<Vec3>;
  readonly velocity: Readonly<Vec3>;
  readonly sleeping: boolean;
  impulse(amount: Vec3, offset?: Vec3): void;
  move(position: Vec3, yaw?: number): void;
  remove(): void;
}
export interface Joint {
  /** Set a hinge's target speed (radians per second), or disable its motor. */
  motor(speed: number | null): void;
  remove(): void;
}
export type Connection =
  | { type: 'distance'; length?: number }
  | { type: 'lock' }
  | { type: 'hinge'; axis: Vec3; pivotA: Vec3; pivotB: Vec3 };

/** A regular grid of ground samples for simulated props. Row-major, with x
 * increasing first and z increasing on each new row. Samples are one block apart. */
export interface PhysicsGround {
  x: number;
  z: number;
  width: number;
  depth: number;
  heights: ArrayLike<number>;
}

export interface PhysicsApi {
  gravity(value: Vec3): void;
  /** A fixed height field. The surface between samples is linearly interpolated. */
  ground(grid: PhysicsGround): { remove(): void };
  body(options: BodyOptions): RigidBody;
  connect(a: RigidBody, b: RigidBody, joint: Connection): Joint;
  /** Build a flexible chain between two existing bodies. Returns intermediate links. */
  rope(a: RigidBody, b: RigidBody, segments: number, display?: (index: number) => Prop): RigidBody[];
  /** A motorized axle on a chassis. Axis and mount are in chassis space. */
  wheel(chassis: RigidBody, wheel: RigidBody, mount: Vec3, axis?: Vec3): Joint;
}
