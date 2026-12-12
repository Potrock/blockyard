import type { PhysicsApi, Prop, Vec3, RigidBody, Joint } from '@platform';

/** A four-wheel, skid-steered rover. The visible model's pivot is its centre.
 * Attach it to a game prop and feed it normalized throttle and turn inputs.
 * Positive throttle goes along local -Z, positive steering turns right.
 */
export function motorRover(physics: PhysicsApi, prop: Prop, position: Vec3, size: Vec3, yaw = 0) {
  const radius = Math.min(size.x * 0.21, size.z * 0.18, size.y * 0.32);
  const chassis = physics.body({
    position,
    yaw,
    prop,
    mass: 4,
    damping: 0.18,
    bounce: 0,
    size: { x: size.x * 0.76, y: size.y * 0.65, z: size.z * 0.8 },
  });
  const wheels: Array<{ wheel: RigidBody; origin: Vec3; side: number; joint: Joint }> = [];
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const mount = { x: side * size.x * 0.39, y: radius - size.y * 0.5, z: end * Math.min(size.z * 0.28, size.x * 0.22) };
      const origin = {
        x: position.x + mount.x * Math.cos(yaw) + mount.z * Math.sin(yaw),
        y: position.y + mount.y,
        z: position.z + mount.z * Math.cos(yaw) - mount.x * Math.sin(yaw),
      };
      const d = radius * 2;
      const wheel = physics.body({
        position: origin,
        size: { x: d, y: d, z: d },
        yaw,
        shape: 'sphere',
        mass: 0.55,
        friction: 1.65,
        bounce: 0,
      });
      const joint = physics.wheel(chassis, wheel, mount);
      wheels.push({ wheel, origin, side, joint });
    }
  let lastLeft = Infinity,
    lastRight = Infinity;
  return {
    chassis,
    drive(throttle: number, turn: number, speed = 5) {
      const clamp = (x: number) => Math.max(-1, Math.min(1, x));
      const velocity = Math.min(Math.abs(speed) / radius, 190);
      const forward = clamp(throttle) * (1 - 0.65 * Math.abs(clamp(turn)));
      const left = clamp(forward + turn * 0.68) * velocity,
        right = clamp(forward - turn * 0.68) * velocity;
      if (left === lastLeft && right === lastRight) return;
      lastLeft = left;
      lastRight = right;
      for (const w of wheels) w.joint.motor(w.side === -1 ? left : right);
    },
    reset() {
      chassis.move(position, yaw);
      for (const w of wheels) w.wheel.move(w.origin, yaw);
      lastLeft = lastRight = Infinity;
    },
    remove() {
      for (const w of wheels) w.wheel.remove();
      chassis.remove();
    },
  };
}
