import type { Vec3 } from '@platform';

export interface SidelineOptions {
  /** Surface height and the playing area's outer edges, in blocks. */
  floor: number;
  halfLength: number;
  halfWidth: number;
  /** Mid-field position and vertical field of view for a landscape screen. */
  camera: { y: number; z: number; fov: number; portraitFov?: number };
}

const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high));

/** One broadcast camera per screen. Call once per frame with the action point,
 * local player's feet (null for a spectator), and an optional scoring beat.
 * The returned pose is reused and can go straight to client.camera.take(). */
export function sidelineCamera({ floor, halfLength, halfWidth, camera }: SidelineOptions) {
  const position = { x: 0, y: camera.y, z: camera.z };
  const target = { x: 0, y: floor, z: 0 };
  const pose = { position, target, fov: camera.fov };
  let started = false,
    split = 0,
    rise = 0,
    elapsed = 10;
  return (dt: number, aspect: number, play: Vec3, local?: Vec3 | null, scored = false) => {
    const portrait = clamp((1.38 - aspect) / 0.94, 0, 1);
    const wide = clamp((aspect - 1.75) / 0.48, 0, 1);
    const ease = (speed: number) => (started ? 1 - Math.exp(-dt * speed) : 1);
    const separation = local ? Math.abs(local.x - play.x) : 0;
    const side = local ? local.z * 0.28 + play.z * 0.72 : play.z;
    // Leave room at the near rail when the player is on the opposite wing.
    const nearRail = local ? Math.max(0, local.z - halfWidth * 0.45) : 0;
    const sideZ = Math.max(nearRail * 1.15 - halfWidth * 0.34, clamp(side, -halfWidth, halfWidth) * (0.5 + 0.07 * wide));
    const high = clamp((play.y - floor - 2.3) * 0.54, 0, 2.3);
    // Widen only if a narrow screen needs to hold a long pass.
    split += (portrait * clamp((separation - halfLength * 0.22) / (halfLength * 0.58), 0, 1) - split) * ease(4);
    rise += (high - rise) * ease(4);
    if (scored) elapsed = 0;
    else elapsed += dt;
    const punch = clamp(elapsed * 6, 0, 1) * Math.max(0, 1 - elapsed) ** 2 * (1 - 0.75 * portrait);
    const portraitFov = camera.portraitFov ?? camera.fov + 4.5;
    pose.fov = camera.fov + portrait * (portraitFov - camera.fov) + split * 7 - wide - punch * 4;
    const centreZ = -0.82 + 1.28 * portrait;
    target.z += (sideZ + centreZ - target.z) * ease(2.5);
    target.y = floor + 0.48 + rise;
    position.y = camera.y + rise * 0.42 + split * 0.65 - punch * 0.85;
    position.z = camera.z + (target.z - centreZ) * 0.8 + split * 1.8 - punch * 1.6;

    // The near sideline projects much wider than the far one. Budget the
    // horizontal space at each subject's depth, including the camera's toe-in.
    const field = Math.tan((pose.fov * Math.PI) / 360) * Math.max(0.2, aspect);
    const dz = position.z - target.z,
      dy = position.y - target.y;
    const distance = Math.hypot(dz, dy);
    const toe = 0.14 - 0.09 * portrait;
    const depth = (at: Vec3) => ((position.z - at.z) * dz + (position.y - at.y) * dy) / distance;
    const centre = (at: Vec3) => at.x / (1 + (toe * (target.z - at.z)) / dz);
    const main = centre(play);
    const room = Math.max(0.35, field * depth(play));
    const margin = 0.64 + 0.06 * portrait - 0.12 * wide;
    const limit = halfLength - Math.min(halfLength * 0.38, room * 0.42);
    let want = clamp(main, -limit, limit);
    if (local) {
      const player = centre(local);
      const near = Math.max(0.35, field * depth(local)) * (0.73 - 0.13 * wide);
      want = clamp(clamp(main + (player - main) * 0.36, -limit, limit), player - near, player + near);
    }
    // The action always takes priority if both subjects cannot fit.
    want = clamp(want, main - room * margin, main + room * margin);
    const drift = Math.abs(target.x - main) / room;
    const speed = 3 + portrait * 1.15 + clamp((drift - 0.45) * 12, 0, 7);
    target.x += (want - target.x) * ease(speed);
    // A hard pass can outrun the normal pan on a portrait screen. Keep a
    // reserve for it before the marker switches to an off-screen arrow.
    const edge = room * 0.79;
    target.x = clamp(target.x, main - edge, main + edge);
    position.x = target.x * (1 - toe);
    started = true;
    return pose;
  };
}
