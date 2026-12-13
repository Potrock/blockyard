import * as C from 'cannon-es';
import type { BodyOptions, Connection, Joint, PhysicsApi, PhysicsGround, RigidBody } from '../api/physics';
import type { Prop, Vec3 } from '../api/types';

function finite(x: number, min = -1000000, max = 1000000) {
  if (!Number.isFinite(x) || x < min || x > max) throw new Error('Invalid physics parameter');
  return x;
}
const vector = (v: Vec3) => new C.Vec3(finite(v.x), finite(v.y), finite(v.z));
const zero = { x: 0, y: 0, z: 0 };

export class Dynamics implements PhysicsApi {
  private world = new C.World({ gravity: new C.Vec3(0, -20, 0), allowSleep: true });
  private bodies = new Map<RigidBody, C.Body>();
  private views = new Map<C.Body, Prop>();
  private groundSamples = 0;
  private groundCount = 0;
  constructor() {
    this.world.broadphase = new C.SAPBroadphase(this.world);
  }
  gravity(v: Vec3) {
    this.world.gravity.copy(vector(v));
  }
  ground({ x, z, width, depth, heights }: PhysicsGround) {
    if (this.groundCount >= 8) throw Error('Use at most eight ground grids.');
    const n = width * depth;
    if (!Number.isInteger(width) || !Number.isInteger(depth) || width < 2 || depth < 2 ||
      width > 256 || depth > 256 || heights.length !== n || n + this.groundSamples > 65536)
      throw Error('Use a ground grid up to 256 × 256 with at most 65,536 total samples.');
    // Cannon's height field uses +Z for up. Rotating onto XZ reverses row order.
    const data = Array.from({ length: width }, (_, i) =>
      Array.from({ length: depth }, (_, j) => finite(heights[(depth - 1 - j) * width + i], -1024, 1024)));
    const body = new C.Body({
      position: new C.Vec3(finite(x), 0, finite(z) + depth - 1),
      shape: new C.Heightfield(data, { elementSize: 1 }),
      material: new C.Material({ friction: .65, restitution: .1 }),
    });
    body.quaternion.setFromAxisAngle(C.Vec3.UNIT_X, -Math.PI / 2);
    body.aabbNeedsUpdate = true;
    this.world.addBody(body);
    this.groundCount++;
    this.groundSamples += n;
    return { remove: () => {
      if (!body.world) return;
      this.world.removeBody(body);
      this.groundCount--;
      this.groundSamples -= n;
    } };
  }
  body(o: BodyOptions): RigidBody {
    if (this.bodies.size >= 512) throw new Error('Physics body limit reached');
    const size = vector(o.size);
    for (const side of [size.x, size.y, size.z]) finite(side, 0.01, 2048);
    const r = size.x / 2;
    const shape =
      o.shape === 'sphere' ? new C.Sphere(r) : o.shape === 'cylinder' ? new C.Cylinder(r, r, size.y, 12) : new C.Box(size.scale(0.5));
    const body = new C.Body({
      fixedRotation: o.fixedRotation ?? false,
      linearDamping: finite(o.damping ?? 0.01, 0, 0.9999),
      position: vector(o.position),
      shape,
      mass: finite(o.mass ?? 0, 0, 1e5),
      material: new C.Material({ friction: finite(o.friction ?? 0.65, 0, 2), restitution: finite(o.bounce ?? 0.1, 0, 1) }),
    });
    const rotate = (yaw: number) => body.quaternion.setFromAxisAngle(C.Vec3.UNIT_Y, finite(yaw));
    rotate(o.yaw ?? 0);
    const api: RigidBody = {
      get position() {
        return { x: body.position.x, y: body.position.y, z: body.position.z };
      },
      get velocity() {
        return { x: body.velocity.x, y: body.velocity.y, z: body.velocity.z };
      },
      get sleeping() {
        return body.sleepState === C.Body.SLEEPING;
      },
      impulse: (amount, offset = zero) => body.applyImpulse(vector(amount), vector(offset)),
      move: (position, yaw) => {
        body.position.copy(vector(position));
        if (yaw !== undefined) rotate(yaw);
        body.velocity.setZero();
        body.angularVelocity.setZero();
        body.aabbNeedsUpdate = true;
        this.world.broadphase.dirty = true;
        body.wakeUp();
        if (o.prop) this.sync(body, o.prop);
      },
      remove: () => {
        if (!this.bodies.delete(api)) return;
        for (const c of [...this.world.constraints]) if (c.bodyA === body || c.bodyB === body) this.world.removeConstraint(c);
        this.views.delete(body);
        this.world.removeBody(body);
      },
    };
    this.bodies.set(api, body);
    this.world.addBody(body);
    if (o.prop) {
      this.views.set(body, o.prop);
      this.sync(body, o.prop);
    }
    return api;
  }
  connect(a: RigidBody, b: RigidBody, joint: Connection): Joint {
    const first = this.bodies.get(a),
      last = this.bodies.get(b);
    if (!first || !last || first === last || this.world.constraints.length >= 512) throw new Error('Invalid physics connection');
    if (joint.type === 'hinge' && vector(joint.axis).lengthSquared() < 0.0001) throw new Error('Missing hinge axis');
    const constraint =
      joint.type === 'hinge'
        ? new C.HingeConstraint(first, last, {
            pivotA: vector(joint.pivotA),
            pivotB: vector(joint.pivotB),
            axisA: vector(joint.axis).unit(),
            axisB: vector(joint.axis).unit(),
          })
        : joint.type === 'lock'
          ? new C.LockConstraint(first, last)
          : new C.DistanceConstraint(first, last, joint.length === undefined ? undefined : finite(joint.length, 0.01, 2048));
    constraint.collideConnected = false;
    this.world.addConstraint(constraint);
    return {
      remove: () => this.world.removeConstraint(constraint),
      motor: (speed) => {
        if (!(constraint instanceof C.HingeConstraint)) throw new Error('A motor needs a hinge');
        if (speed === null) return constraint.disableMotor();
        constraint.setMotorSpeed(finite(speed, -200, 200));
        constraint.enableMotor();
        first.wakeUp();
        last.wakeUp();
      },
    };
  }
  wheel(chassis: RigidBody, wheel: RigidBody, mount: Vec3, axis = { x: 1, y: 0, z: 0 }) {
    return this.connect(chassis, wheel, { type: 'hinge', axis, pivotA: mount, pivotB: zero });
  }
  rope(a: RigidBody, b: RigidBody, segments: number, display?: (index: number) => Prop) {
    const count = Math.floor(finite(segments, 2, 32));
    if (
      !this.bodies.has(a) ||
      !this.bodies.has(b) ||
      a === b ||
      this.bodies.size + count - 1 > 512 ||
      this.world.constraints.length + count > 512
    )
      throw new Error('Invalid rope or insufficient physics budget');
    const links: RigidBody[] = [];
    const from = vector(a.position),
      end = vector(b.position);
    const length = from.distanceTo(end) / count;
    finite(length, 0.02, 2048);
    let previous = a;
    for (let i = 1; i < count; i++) {
      const position = new C.Vec3();
      from.lerp(end, i / count, position);
      const d = Math.min(0.16, length);
      const link = this.body({ mass: 0.25, shape: 'sphere', size: { x: d, y: d, z: d }, position, prop: display?.(i - 1) });
      this.connect(previous, link, { type: 'distance', length });
      links.push(link);
      previous = link;
    }
    this.connect(previous, b, { type: 'distance', length });
    return links;
  }
  private sync(body: C.Body, prop: Prop) {
    const { position: p, quaternion: q } = body;
    prop.position.set(p.x, p.y, p.z);
    prop.quaternion.set(q.x, q.y, q.z, q.w);
  }
  step(dt: number) {
    if (!this.bodies.size) return;
    this.world.step(1 / 60, Math.min(dt, 0.1), 6);
    for (const [body, prop] of this.views) if (body.sleepState !== C.Body.SLEEPING) this.sync(body, prop);
  }
}
