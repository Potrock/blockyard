import type { Vec3 } from '@platform';
import type { Client, Figure, KitControls } from '@platform/client';
import { sidelineCamera, type SidelineOptions } from './sideline';

/** Close to the action, with a higher view as play approaches the boards.
 * The camera keeps the same bearings for a pass. Only distance changes to
 * fit a high lob, a second subject or a narrow screen. */
export function courtsideCamera({ floor, halfLength, halfWidth }: SidelineOptions) {
  const target = { x: 0, y: floor, z: 0 };
  const position = { x: 0, y: floor, z: 0 };
  const pose = { target, position, fov: 36 };
  let distance = 0;
  let previousSide = 0;
  let lift = 0;
  return (
    dt: number,
    aspect: number,
    play: Vec3,
    local?: Vec3 | null,
    reverse = false,
    figures?: readonly Figure[],
    holder?: string | null,
  ) => {
    const side = reverse ? -1 : 1;
    const cut = previousSide !== side;
    previousSide = side;
    const portrait = clamp((1.38 - aspect) / 0.94);
    const ease = (speed: number) => (cut ? 1 : 1 - Math.exp(-dt * speed));
    // A carrier can jump well above the ball. Track the head as well and
    // reserve space for the scoreboard, right up to the release.
    let subject = local;
    if (!subject && figures && holder) {
      for (const f of figures) {
        if (f.player !== holder) continue;
        const p = f.root.position;
        if (Math.hypot(p.x - play.x, p.z - play.z) < 2.6) subject = p;
        break;
      }
    }
    const anchor = local ?? play;
    const split = local ? Math.hypot(local.x - play.x, local.z - play.z) : 0;
    const share = 1 - clamp((split - 5 + 2 * portrait) / 6);
    const hot = Math.max(0, (play.y - floor - 1.95) * share, subject ? subject.y - floor : 0);
    const x = anchor.x + (play.x - anchor.x) * 0.48 * share;
    const z = anchor.z + (play.z - anchor.z) * 0.48 * share;
    const lag = Math.hypot(target.x - x, target.z - z);
    const pan = ease(8 + 8 * clamp((lag - 1.9) / 2));
    target.x += (x - target.x) * pan;
    target.z += (z - target.z) * pan;
    target.y += (floor + 1.03 + Math.min(2.7, hot * 0.66) - target.y) * ease(8);
    // On a hard cut or a turnover, never point at the empty space between players.
    target.x = anchor.x + limit(target.x - anchor.x, 3.9 - 2.97 * portrait);
    target.z = anchor.z + limit(target.z - anchor.z, 3.3);
    const rail = clamp((side * target.z - halfWidth * 0.46) / (halfWidth * 0.54));
    const tilt = -0.32 * limit(target.x / halfLength, 1);
    const across = Math.sqrt(1 - tilt * tilt);
    // Crane up over a player in the foreground. The gradual return avoids
    // bobbing every time a skater crosses the line of sight.
    let rise = 0;
    if (figures) {
      const sight = local ?? play;
      for (const f of figures) {
        if (!f.player || f.player === holder) continue;
        const p = f.root.position,
          dx = p.x - sight.x,
          dz = side * (p.z - sight.z);
        const ahead = tilt * dx + across * dz;
        if (ahead < 0.36 || ahead > 6 || p.y + 2.15 < sight.y) continue;
        const gap = Math.abs(across * dx - tilt * dz);
        const cover = clamp((1.54 - gap) / 1.12) * clamp((ahead - 0.36) * 2.1) * clamp((6 - ahead) / 2);
        rise = Math.max(rise, cover);
      }
    }
    lift += (rise - lift) * ease(rise > lift ? 4.7 : 1.65);
    const up = Math.max(0.205 + rail * (reverse ? 0.48 : 0.25), 0.28 + 0.51 * lift);
    const level = Math.sqrt(1 - up * up);
    pose.fov = 35 + 11 * portrait;
    const field = Math.tan((pose.fov * Math.PI) / 360);
    // Calculate how far back the lens needs to be to keep a point inside
    // the safe frame. Project onto the camera's axes before applying zoom.
    const fit = (p: Vec3, high = 0) => {
      const dx = p.x - target.x,
        dy = p.y + high - target.y,
        dz = (p.z - target.z) * side;
      const toward = tilt * dx + across * dz;
      // A spectator follows the puck even when its carrier briefly leaves the edge.
      const horizontal = high && !local ? 0 : Math.abs(across * dx - tilt * dz) / (Math.max(0.25, aspect) * 0.78);
      const vertical = Math.abs(level * dy - up * toward) / 0.79;
      return level * toward + up * dy + Math.max(horizontal, vertical) / field;
    };
    const minimum = Math.max(6.8 + portrait * 1.65, fit(anchor), subject ? fit(subject, 2.58) : 0, local ? 0 : fit(play));
    let wanted = Math.max(minimum, 6.55 + hot * 1.4);
    if (local && share > 0) wanted += Math.max(0, Math.min(13, fit(play)) - wanted) * share;
    distance += (wanted - distance) * ease(wanted > distance ? 9 : 3);
    distance = Math.max(minimum, distance);
    position.x = target.x + distance * level * tilt;
    position.y = target.y + distance * up;
    position.z = target.z + distance * level * across * side;
    return pose;
  };
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const limit = (x: number, n: number) => Math.min(n, Math.max(-n, x));

/** Add a view switch to a sideline game. A reverse angle is for spectators
 * only, so the controls never swap left and right under a player's feet. */
export function matchCamera(options: SidelineOptions, spectatorLabels?: Readonly<Record<string, string | null>>) {
  const broadcast = sidelineCamera(options);
  const close = courtsideCamera(options);
  let angle = 0;
  let watching: boolean | undefined;
  return {
    controls(client: Client, c: KitControls, playing: boolean) {
      if (!c.pressed('KeyV', true)) return;
      c.consume('KeyV');
      angle = (angle + 1) % (playing ? 2 : 3);
      client.hud.toast(['Broadcast', playing ? 'Player view' : 'Close view', 'Reverse view'][angle]);
    },
    frame(client: Client, dt: number, play: Vec3, local: Vec3 | null, scored = false, holder?: string | null) {
      if (spectatorLabels && watching !== !local) {
        watching = !local;
        client.input.touchLabels(watching ? spectatorLabels : {});
      }
      if (local && angle === 2) angle = 0;
      const aspect = client.view.camera.aspect;
      const main = broadcast(dt, aspect, play, local, scored);
      client.camera.take(angle ? close(dt, aspect, play, local, angle === 2, client.figures.all, holder) : main);
    },
    get reverse() {
      return angle === 2;
    },
  };
}
