import { Blueprint, math, type Vec3, type VehicleDefinition } from '@platform';
import { currentAt, seaMarks } from './tides';
import { coastDistance, nearestIsland, sea, type SeaChart } from './chart';

export type Sail = 'coral' | 'teal' | 'sun' | 'night';

/** The mast steps forward of the driver. A lateen sail leaves a sight line past the helm. */
export function sailingBoat(sail: Sail = 'coral') {
  const color = { coral: 'red_canvas', teal: 'blue_canvas', sun: 'mango', night: 'inkwell' }[sail];
  const b = new Blueprint({ x: -14, y: -4, z: -17 }, { x: 29, y: 47, z: 40 });
  const box = (x: number, y: number, z: number, X: number, Y: number, Z: number, block: string) =>
    b.fill({ x, y, z }, { x: X, y: Y, z: Z }, block);

  // A flared hull, caulked seams, a curved gunwale and a gold-edged transom.
  for (let z = -16; z <= 20; z++) {
    const w = Math.round(z < -9 ? 11 - (-z - 9) * 0.49 : z < 6 ? 11 : 11 - (z - 5) ** 1.7 * 0.106);
    const rim = 4 + Math.max(0, Math.floor((-z - 7) / 3), Math.floor((z - 8) / 3));
    for (let x = -w; x <= w; ++x) {
      const edge = Math.abs(x) === w || z === -16;
      const wet = Math.abs(x) > w - 3 || z === -16;
      b.set(x, 0, z, 'inkwell');
      if (!wet) { b.set(x, -1, z, 'caulk'); b.set(x, -2, z, 'cedar'); }
      if (edge) {
        b.set(x, 1, z, color).set(x, 2, z, 'brass');
        for (let y = 3; y < rim; y++) b.set(x, y, z, 'cedar');
        b.set(x, rim, z, 'caulk').set(x, rim + 1, z, Math.abs(z % 7) === 3 ? 'brass' : color);
      } else {
        b.set(x, 2, z, (x + 1) % 4 ? 'jetty' : 'palm_bark');
        if (z < -12 || z > 11 || Math.abs(x) === w - 1) b.set(x, 3, z, 'cedar');
      }
      if (z === -16 && Math.abs(x) <= 2) {
        const y = Math.abs(x);
        b.set(x, 4, -17, y === 0 ? 'lagoon_gem' : 'brass');
        if (y < 2) b.set(x, 5 - y, -17, 'brass').set(x, 3 + y, -17, 'brass');
      }
    }
  }
  for (const d of [-1, 1]) {
    // Paired cabin lamps and oars in their locks.
    const x = d * 8;
    box(x, 4, -13, x, 10, -13, 'caulk');
    box(x - 1, 7, -14, x + 1, 7, -12, 'inkwell');
    box(x, 8, -13, x, 9, -13, 'sol');
    box(x - 1, 10, -14, x + 1, 10, -12, 'inkwell');
    b.set(x, 11, -13, 'brass');
    for (let n = 0; n < 15; n++) {
      const u = (10 + Math.round(n * 0.27)) * d;
      const v = 7 - Math.round(n * 0.41);
      b.set(u, v, 5 - n, n === 3 ? 'brass' : 'cedar');
      if (n > 10) b.set(u, v + 1, 5 - n, n > 12 ? color : 'jetty');
    }
  }
  // Wheel grips are 0.28 m out from the centreline and 0.42 m ahead.
  box(0, 3, 4, 0, 11, 4, 'caulk');
  for (let x = -2; x <= 2; ++x) for (let y = -2; y <= 2; ++y) {
    const d2 = x * x + y * y;
    if (d2 <= 5 && d2 !== 2) b.set(x, 11 + y, 3, d2 === 0 ? 'brass' : d2 > 2 ? 'cedar' : 'inkwell');
  }
  for (const d of [-1, 1]) b.set(3 * d, 11, 3, 'brass').set(0, 11 + d * 3, 3, 'brass');
  box(0, 3, 9, 0, 41, 9, 'cedar');
  box(-1, 3, 8, 1, 5, 10, 'caulk');
  box(-1, 6, 8, 1, 6, 10, 'brass');
  box(-14, 15, 9, 3, 15, 9, 'cedar');
  box(1, 15, 14, 11, 15, 14, 'cedar');
  box(1, 15, 9, 1, 15, 14, 'cedar');
  // The wind bows the two sails. A compass star is woven into the mainsail.
  for (let row = 0; row < 22; ++row) {
    const width = 14 - Math.floor(row * 0.62);
    const z = 10 + Math.round(2.6 * Math.sin(Math.PI * row / 21));
    for (let x = 1; x <= width; ++x) {
      const stripe = row < 2 || row === 17 || row === 18 || x === width || x === 1;
      const u = Math.abs(x - 6), v = Math.abs(row - 7);
      const star = u + v < 4 || ((!u || !v) && u + v === 4);
      const fill = stripe ? color : star ? u + v < 2 ? 'brass' : color : 'sailcloth';
      b.set(-x, 16 + row, z, fill);
    }
    if (row < 17) {
      const edge = 11 - Math.floor(row * 0.55);
      const a = 14 - Math.floor(row / 4);
      for (let x = 2; x <= edge; x++) b.set(x, 16 + row, a,
        row === 0 || row === 11 || row === 12 || x === 2 ? color : 'sailcloth');
    }
  }
  // Forked pennant, brass finial and a little gilded prow.
  for (let j = 0; j < 4; ++j) {
    const x = j === 0 || j === 3 ? 9 : 7;
    box(1, 38 + j, 9, x, 38 + j, 9, color);
    b.set(3, 38 + j, 9, 'brass');
  }
  b.set(0, 42, 9, 'brass');
  box(0, 0, 20, 0, 10, 20, 'cedar');
  b.set(0, 10, 21, 'brass').set(0, 11, 21, 'brass').set(0, 11, 22, 'sol');
  return { blueprint: b, pivot: { x: 0.5, y: 0, z: 0.5 }, scale: 0.14 };
}

export interface SailingState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  turn: number;
  phase: number;
  look: number;
  tilt: number;
  level: number;
}

export function setSail(from: Vec3, toward: Vec3, level = 0): SailingState {
  return { x: from.x, z: from.z, yaw: Math.atan2(from.x - toward.x, from.z - toward.z),
    speed: 0, turn: 0, phase: 0, look: 0, tilt: 0.37, level: Math.min(3, Math.max(0, level)) };
}

/** Deterministic controls. The shore test also runs ahead of loaded terrain on the client. */
export function sailboat(plan: SeaChart): VehicleDefinition<SailingState> {
  const e = new math.Euler(0, 0, 0, 'YXZ');
  const camera = new math.Vector3(), target = new math.Vector3();
  const tides = seaMarks(plan).filter(m => m.kind === 'eddy');
  const max = Math.max(...plan.islands.map(i => Math.hypot(i.x, i.z))) + 60;
  const clear = (x: number, z: number) => {
    const isle = nearestIsland(plan, x, z);
    if (Math.abs(isle.x + 0.5 - x) < 3.2 && z > isle.z && z < isle.launch.z - 0.9) return false;
    if (!isle.index && Math.abs(Math.abs(x - 0.5) - 14) < 3.6 && z > -1 && z < 14) return false;
    return Math.hypot(x, z) < max && coastDistance(isle, x, z) > 2.95;
  };
  return {
    step(s, c, dt) {
      const fwd = c.isDown('KeyW') || c.isDown('ArrowUp');
      const reverse = c.isDown('KeyS') || c.isDown('ArrowDown');
      const left = c.isDown('KeyA') || c.isDown('ArrowLeft');
      const right = c.isDown('KeyD') || c.isDown('ArrowRight');
      const trim = c.isDown('Space');
      // Even the starter boat can sail straight out of an eddy.
      const pull = currentAt(tides, s.x, s.z);
      const top = (10 + s.level * 2.25) * (1 - 0.54 * pull);
      const goal = trim ? 0 : fwd === reverse ? 0 : fwd ? top : -4.8;
      const accel = trim ? 18 : goal && goal * s.speed >= 0 ? 6.7 : goal ? 11 : 3.6;
      s.speed += Math.sign(goal - s.speed) * Math.min(accel * dt, Math.abs(goal - s.speed));
      const steer = (Number(left) - Number(right)) * (1.85 - 0.65 * Math.min(1, Math.abs(s.speed) / top));
      s.turn += (steer - s.turn) * (1 - Math.exp(-dt * 7));
      s.yaw += s.turn * dt;
      const x = s.x - Math.sin(s.yaw) * dt * s.speed;
      const z = s.z - Math.cos(s.yaw) * dt * s.speed;
      if (clear(x, z)) { s.x = x; s.z = z; }
      else if (clear(x, s.z)) { s.x = x; s.speed *= 0.84; }
      else if (clear(s.x, z)) { s.z = z; s.speed *= 0.84; }
      else s.speed = 0;
      s.phase += (1.86 + 3.3 * pull + Math.abs(s.speed) * 0.17) * dt;
      s.look = Math.max(-2.65, Math.min(2.65, s.look - c.mouseX * 0.003));
      s.tilt = Math.max(0.07, Math.min(0.96, s.tilt + c.mouseY * 0.0026));
      if (Math.abs(s.speed) > 0.8 && Math.abs(c.mouseX) < 0.5) s.look *= Math.exp(-2.2 * dt);
    },
    rider(s) {
      const angle = Math.min(0.42, Math.max(-0.42, s.turn * 0.27));
      const x = 0.28 * Math.cos(angle), y = 0.28 * Math.sin(angle);
      return {
        left: { x, y: 1.18 - y, z: 0.42 }, right: { x: -x, y: 1.18 + y, z: 0.42 },
        crouch: 0.29 + Math.abs(s.turn) * 0.05, lean: -0.058 * s.turn,
      };
    },
    pose(s, position, quaternion) {
      const roll = s.turn * s.speed * -0.006 + Math.sin(s.phase * 0.61) * 0.035;
      position.set(s.x, sea + 0.045 * Math.sin(s.phase), s.z);
      quaternion.setFromEuler(e.set(-0.014 * Math.cos(s.phase) - s.speed * 0.004, s.yaw + Math.PI, -roll, 'YXZ'));
    },
    camera(s, cam, dt, world) {
      const dx = -Math.sin(s.yaw + s.look), dz = -Math.cos(s.yaw + s.look);
      const distance = 9.5;
      camera.set(s.x - dx * distance * Math.cos(s.tilt), sea + 2.2 + Math.sin(s.tilt) * distance, s.z - dz * distance * Math.cos(s.tilt));
      camera.y = Math.max(camera.y, world.surfaceY(camera.x, camera.z) + 1.4);
      target.set(s.x + dx * 4, sea + 1.45, s.z + dz * 4);
      cam.position.lerp(camera, cam.snap ? 1 : 1 - Math.exp(-dt * 10));
      cam.target.lerp(target, cam.snap ? 1 : 1 - Math.exp(-dt * 13));
      cam.fov = 64 + Math.min(7, Math.abs(s.speed) * 0.48);
    },
  };
}

/** Launch a little beyond the destination-facing beach. From the main pier the
 * first voyage sets off directly down the channel. No need to guess which way
 * to turn when leaving a northern island to head south (or vice versa). */
export function embark(plan: SeaChart, from: number, to: number, level = 0) {
  const port = plan.islands[from], dest = plan.islands[to];
  const dx = dest.x - port.x, dz = dest.z - port.z;
  const d = Math.hypot(dx, dz);
  if (d === 0) return setSail(port.launch, { ...port.launch, z: port.launch.z + 5 }, level);
  const along = port.radius + 7;
  const start = !from && dz > Math.abs(dx) ? port.launch : {
    x: port.x + 0.5 + dx / d * along, y: sea, z: port.z + 0.5 + dz / d * along,
  };
  return setSail(start, dest.beacon, level);
}
